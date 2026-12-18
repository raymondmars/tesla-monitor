"""季度产量 / 交付 / 储能部署：来自特斯拉在 SEC 提交的 8-K（附件 99.1 即 P&D 新闻稿）。

P&D 新闻稿在每季度结束后第一个月的头几天发布，8-K 条目为 2.02 + 9.01；
同条目的财报 8-K 在月底，靠发布日期区分。首次运行会回填 EDGAR 列表里能看到的全部季度。
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import date, timedelta

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from ..base import Collector, RunContext, Skipped
from ..config import get_settings

CIK = "1318605"
SUBMISSIONS = f"https://data.sec.gov/submissions/CIK{int(CIK):010d}.json"
ARCHIVE = f"https://www.sec.gov/Archives/edgar/data/{CIK}"
NUM = re.compile(r"^\(?[\d,]+\)?$")


@dataclass
class PdFigures:
    production: dict[str, int]   # keys: model_3y, other, total
    deliveries: dict[str, int]
    storage_gwh: float | None


def quarter_for_filing(filed: date) -> tuple[date, date] | None:
    """P&D 8-K 的发布日期 → 对应季度的起止日。不是 P&D 窗口则返回 None。"""
    if filed.month not in (1, 4, 7, 10) or filed.day > 10:
        return None
    end = filed.replace(day=1) - timedelta(days=1)
    start = date(end.year, end.month - 2, 1)
    return start, end


# 2019 年只有 "Model 3"，之后是 "Model 3/Y"
ROW_KEYS = (("model_3y", re.compile(r"model\s*3\b(\s*/\s*y)?", re.I)),
            # 2022 年及以前的新闻稿里，3/Y 以外只有 Model S/X 一行
            ("other", re.compile(r"other\s+models|model\s*s\s*/\s*x", re.I)),
            ("total", re.compile(r"^total$", re.I)))


def parse_pd_release(html: str) -> PdFigures | None:
    tree = HTMLParser(html)
    production: dict[str, int] = {}
    deliveries: dict[str, int] = {}
    for tr in tree.css("tr"):
        cells = [c.text(separator=" ", strip=True).replace("\xa0", " ").strip() for c in tr.css("td,th")]
        cells = [c for c in cells if c and c not in ("$", "%")]
        if not cells:
            continue
        label = cells[0]
        # 数字可能被 HTML 标签拆开（如 "258,5 8 0"），先去掉空白再判断
        # "-" 表示 0（如 2021 Q1 Model S/X 停产）
        compact = ["0" if c in ("-", "—", "–") else re.sub(r"\s+", "", c) for c in cells[1:]]
        nums = [int(c.strip("()").replace(",", "")) for c in compact if NUM.match(c)]
        for key, pat in ROW_KEYS:
            if pat.search(label) and len(nums) >= 2 and key not in production:
                production[key], deliveries[key] = nums[0], nums[1]
    if "total" not in deliveries:
        return None
    text = tree.body.text(separator=" ") if tree.body else ""
    # 2024 Q1 用 MWh（"deployed 4,053 MWh"），之后用 GWh；更早的新闻稿没有储能数字
    m = re.search(r"deployed\s+([\d.,]+)\s*(GWh|MWh)", text, re.I)
    storage = None
    if m:
        storage = float(m.group(1).replace(",", ""))
        if m.group(2).lower() == "mwh":
            storage = round(storage / 1000, 3)
    return PdFigures(production, deliveries, storage)


class SecDeliveries(Collector):
    name = "sec_deliveries"
    source_id = "sec_edgar"
    description = "季度产量 / 交付 / 储能部署（SEC 8-K 附件）"
    interval = timedelta(hours=6)

    def run(self, ctx: RunContext) -> str:
        ua = get_settings().sec_user_agent
        if not ua or "@" not in ua:
            raise Skipped("SEC 要求 User-Agent 带联系邮箱：请在 .env 设置 SEC_USER_AGENT")
        headers = {"User-Agent": ua}
        subs = json.loads(ctx.fetch(SUBMISSIONS, headers=headers, min_interval=0.2).text)
        recent = subs["filings"]["recent"]
        done = {r["period_start"] for r in ctx.conn.execute(
            "select distinct period_start from observations where metric_key='deliveries.total' and source_id='sec_edgar'")}
        found = []
        for i, form in enumerate(recent["form"]):
            if form != "8-K" or "2.02" not in recent["items"][i]:
                continue
            q = quarter_for_filing(date.fromisoformat(recent["filingDate"][i]))
            if not q or (q[0] in done and not ctx.force):
                continue
            acc = recent["accessionNumber"][i].replace("-", "")
            idx = json.loads(ctx.fetch(f"{ARCHIVE}/{acc}/index.json", headers=headers, min_interval=0.2).text)
            exhibits = [it["name"] for it in idx["directory"]["item"]
                        if re.search(r"ex(hibit)?[-_]?99", it["name"], re.I) and it["name"].endswith((".htm", ".html"))]
            for ex in exhibits:
                snap = ctx.fetch(f"{ARCHIVE}/{acc}/{ex}", headers=headers, min_interval=0.2)
                figs = parse_pd_release(snap.text)
                if not figs:
                    continue
                start, end = q
                for kind, table in (("production", figs.production), ("deliveries", figs.deliveries)):
                    for key, val in table.items():
                        ctx.observe(f"{kind}.{key}", "global", end, val, "vehicles", confidence="official",
                                    snapshot=snap, period_start=start, period_end=end)
                if figs.storage_gwh is not None:
                    ctx.observe("energy_storage.deployed", "global", end, figs.storage_gwh, "GWh",
                                confidence="official", snapshot=snap, period_start=start, period_end=end)
                label = f"Q{(end.month - 1) // 3 + 1} {end.year}"
                ctx.event("earnings", "global", date.fromisoformat(recent["filingDate"][i]),
                          f"{label} 产量与交付：交付 {figs.deliveries['total']:,} 辆",
                          summary=f"产量 {figs.production.get('total', 0):,} 辆" +
                                  (f"，储能部署 {figs.storage_gwh} GWh" if figs.storage_gwh else ""),
                          source_url=snap.url)
                found.append(label)
                break
        return ("新增 " + "、".join(found)) if found else "没有新的季度报告"
