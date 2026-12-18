"""NHTSA 召回与缺陷调查（只保留特斯拉）。

召回：美国交通部开放数据（Socrata）的 Recalls Data 数据集，JSON。
调查：NHTSA ODI 的 FLAT_INV.zip，制表符分隔，一个调查按车型 × 年款展开成多行，按调查编号合并。
"""

from __future__ import annotations

import io
import json
import re
import zipfile
from collections import Counter
from datetime import date, datetime, timedelta
from typing import Any, Iterable

from ..base import Collector, RunContext

RECALLS_URL = ("https://data.transportation.gov/resource/6axg-epim.json"
               "?$limit=5000&$order=report_received_date&$where=upper(manufacturer)%20like%20'%25TESLA%25'")
INV_URL = "https://static.nhtsa.gov/odi/ffdd/inv/FLAT_INV.zip"

MODEL_RE = re.compile(r"\b(Model\s+[SXY3]|Cybertruck|Cybercab|Semi|Roadster)\b", re.I)
INV_KINDS = {"PE": "初步评估", "EA": "工程分析", "RQ": "召回质询", "DP": "缺陷请愿",
             "AQ": "审计质询", "RP": "召回请愿"}


def models_in(text: str) -> list[str]:
    """'2017-2025 Model 3, and 2020-2025 Model Y' → ['Model 3', 'Model Y']"""
    seen: list[str] = []
    for m in MODEL_RE.findall(text or ""):
        name = re.sub(r"\s+", " ", m).title()
        if name not in seen:
            seen.append(name)
    return seen


def is_ota(corrective_action: str) -> bool:
    return bool(re.search(r"over[- ]the[- ]air|\bOTA\b", corrective_action or "", re.I))


def parse_recall(r: dict[str, Any]) -> dict[str, Any]:
    affected = r.get("potentially_affected")
    link = r.get("recall_link")
    return {
        "campaign_id": r["nhtsa_id"],
        "received_date": datetime.fromisoformat(r["report_received_date"][:10]).date(),
        "subject": r.get("subject"),
        "component": r.get("component"),
        "potentially_affected": int(affected) if affected and str(affected).isdigit() else None,
        "ota_remedy": is_ota(r.get("corrective_action", "")),
        "models": models_in(r.get("defect_summary", "")),
        "defect_summary": r.get("defect_summary"),
        "consequence": r.get("consequence_summary"),
        "corrective_action": r.get("corrective_action"),
        "url": link.get("url") if isinstance(link, dict) else f"https://www.nhtsa.gov/recalls?nhtsaId={r['nhtsa_id']}",
    }


def _ymd(s: str) -> date | None:
    s = (s or "").strip()
    try:
        return datetime.strptime(s, "%Y%m%d").date() if s else None
    except ValueError:
        return None


def parse_investigations(lines: Iterable[str]) -> dict[str, dict[str, Any]]:
    """FLAT_INV 行 → {调查编号: 合并后的记录}，只保留特斯拉。"""
    out: dict[str, dict[str, Any]] = {}
    for line in lines:
        f = line.rstrip("\r\n").split("\t")
        if len(f) < 10:
            continue
        if "TESLA" not in f[1].upper() and "TESLA" not in f[5].upper():
            continue
        num = f[0].strip()
        prefix = re.match(r"[A-Z]+", num)
        inv = out.setdefault(num, {
            "action_number": num, "kind": prefix.group(0) if prefix else "?",
            "opened": _ymd(f[6]), "closed": _ymd(f[7]), "models": [], "years": set(),
            "component": f[4].strip(), "subject": f[9].strip(),
            "summary": f[10].strip() if len(f) > 10 else None, "campaign_id": f[8].strip() or None,
        })
        model = f[2].strip().title()
        if model and model not in inv["models"]:
            inv["models"].append(model)
        if f[3].strip().isdigit() and f[3].strip() != "9999":
            inv["years"].add(int(f[3]))
    for inv in out.values():
        ys = sorted(inv.pop("years"))
        inv["model_years"] = (f"{ys[0]}–{ys[-1]}" if len(ys) > 1 else str(ys[0])) if ys else None
    return out


def month_start(d: date) -> date:
    return d.replace(day=1)


def month_end(d: date) -> date:
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


class NhtsaRecalls(Collector):
    name = "nhtsa_recalls"
    source_id = "nhtsa_recalls"
    description = "NHTSA 召回（特斯拉）：次数、涉及车辆、是否 OTA 修复"
    interval = timedelta(hours=12)

    def run(self, ctx: RunContext) -> str:
        snap = ctx.fetch(RECALLS_URL)
        if not snap.changed and not ctx.force:
            return "unchanged"
        rows = [parse_recall(r) for r in json.loads(snap.text) if r.get("nhtsa_id") and r.get("report_received_date")]
        new = 0
        for r in rows:
            cur = ctx.conn.execute(
                """insert into nhtsa_recalls (campaign_id, received_date, subject, component, potentially_affected,
                       ota_remedy, models, defect_summary, consequence, corrective_action, url, raw, snapshot_id)
                   values (%(campaign_id)s,%(received_date)s,%(subject)s,%(component)s,%(potentially_affected)s,
                       %(ota_remedy)s,%(models)s,%(defect_summary)s,%(consequence)s,%(corrective_action)s,%(url)s,%(raw)s,%(snap)s)
                   on conflict (campaign_id) do update set
                       subject=excluded.subject, component=excluded.component,
                       potentially_affected=excluded.potentially_affected, ota_remedy=excluded.ota_remedy,
                       models=excluded.models, defect_summary=excluded.defect_summary, consequence=excluded.consequence,
                       corrective_action=excluded.corrective_action, raw=excluded.raw, snapshot_id=excluded.snapshot_id,
                       updated_at=now()
                   returning (xmax = 0) as inserted""",
                {**r, "raw": ctx.jsonb({k: str(v) for k, v in r.items()}), "snap": snap.id}).fetchone()
            if cur["inserted"]:
                new += 1
            n = r["potentially_affected"]
            ota = "，OTA 修复" if r["ota_remedy"] else ""
            ctx.event("recall", "US", r["received_date"], f"召回 {r['campaign_id']}：{r['subject'] or r['component']}",
                      summary=f"{'、'.join(r['models']) or '车型见原文'}；可能受影响 {n:,} 辆{ota}" if n else None,
                      source_url=r["url"])

        count: Counter[date] = Counter()
        vehicles: Counter[date] = Counter()
        for r in rows:
            m = month_start(r["received_date"])
            count[m] += 1
            vehicles[m] += r["potentially_affected"] or 0
        for m in sorted(count):
            ctx.observe("nhtsa.recalls.count", "US", month_end(m), count[m], "recalls", confidence="official",
                        snapshot=snap, period_start=m, period_end=month_end(m))
            ctx.observe("nhtsa.recalls.vehicles", "US", month_end(m), vehicles[m], "vehicles", confidence="official",
                        snapshot=snap, period_start=m, period_end=month_end(m))
        return f"特斯拉召回 {len(rows)} 次（新增 {new}），最近一次 {max(r['received_date'] for r in rows):%Y-%m-%d}"


class NhtsaInvestigations(Collector):
    name = "nhtsa_investigations"
    source_id = "nhtsa_odi"
    description = "NHTSA 缺陷调查（特斯拉）：立案、升级、结案"
    interval = timedelta(hours=12)

    def run(self, ctx: RunContext) -> str:
        snap = ctx.fetch(INV_URL, timeout=180)
        if not snap.changed and not ctx.force:
            return "unchanged"
        with zipfile.ZipFile(io.BytesIO(snap.content)) as z:
            name = next(n for n in z.namelist() if n.upper().endswith(".TXT"))
            with z.open(name) as fh:
                invs = parse_investigations(io.TextIOWrapper(fh, encoding="utf-8", errors="replace"))

        for inv in invs.values():
            ctx.conn.execute(
                """insert into nhtsa_investigations (action_number, kind, opened, closed, models, model_years, component,
                       subject, summary, campaign_id, snapshot_id)
                   values (%(action_number)s,%(kind)s,%(opened)s,%(closed)s,%(models)s,%(model_years)s,%(component)s,
                       %(subject)s,%(summary)s,%(campaign_id)s,%(snap)s)
                   on conflict (action_number) do update set
                       closed=excluded.closed, models=excluded.models, model_years=excluded.model_years,
                       component=excluded.component, subject=excluded.subject, summary=excluded.summary,
                       campaign_id=excluded.campaign_id, snapshot_id=excluded.snapshot_id, updated_at=now()""",
                {**inv, "snap": snap.id})
            label = INV_KINDS.get(inv["kind"], inv["kind"])
            url = f"https://www.nhtsa.gov/?nhtsaId={inv['action_number']}"
            if inv["opened"]:
                ctx.event("regulatory", "US", inv["opened"],
                          f"NHTSA {label}立案 {inv['action_number']}：{inv['subject']}",
                          summary=f"{'、'.join(inv['models'])} {inv['model_years'] or ''}".strip(), source_url=url)
            if inv["closed"]:
                tail = f"，导致召回 {inv['campaign_id']}" if inv["campaign_id"] else ""
                ctx.event("regulatory", "US", inv["closed"],
                          f"NHTSA {label}结案 {inv['action_number']}{tail}", summary=inv["subject"], source_url=url)

        open_now = sum(1 for i in invs.values() if not i["closed"])
        ctx.observe("nhtsa.investigations.open", "US", date.today(), open_now, "investigations",
                    confidence="official", snapshot=snap)
        return f"特斯拉缺陷调查 {len(invs)} 项，未结 {open_now} 项"
