"""季度财务数据：解析特斯拉 10-Q / 10-K 的 XBRL 实例文件。

SEC 的 companyfacts 接口只有不带维度的合计数，按业务拆分的收入和成本（汽车销售、碳积分、
储能、服务）和地区收入都是带维度的数据，只在每份财报的实例文件里，所以逐份解析。

流程：
  1. 列出 2019 年以来的 10-Q / 10-K，没处理过的下载实例文件，需要的数值存入 sec_xbrl_facts；
  2. 按指标从 sec_xbrl_facts 推算单季度数：有三个月数值直接用，否则用年初至今累计值相减
     （第四季度 = 全年 − 前三季度，现金流在 10-Q 里只有累计值）；
  3. 写入 observations。
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from ..base import Collector, RunContext, Skipped
from ..config import get_settings
from .sec_deliveries import ARCHIVE, SUBMISSIONS

FIRST_YEAR = 2019
FILINGS_URL = "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001318605&type=10-&dateb=&owner=include&count=40"
XBRLI = "{http://www.xbrl.org/2003/instance}"
XBRLDI = "{http://xbrl.org/2006/xbrldi}"
AXES = {"srt:ProductOrServiceAxis", "us-gaap:StatementBusinessSegmentsAxis", "srt:StatementGeographicalAxis"}

REV = ("RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "OperatingLeasesIncomeStatementLeaseRevenue")
COST = ("CostOfRevenue", "CostOfGoodsAndServicesSold")
PS = "srt:ProductOrServiceAxis"
GEO = "srt:StatementGeographicalAxis"


@dataclass(frozen=True)
class Spec:
    metric: str
    concepts: tuple[str, ...]
    axis: str = ""
    members: tuple[str, ...] = ("",)
    instant: bool = False
    entity: str = "global"


SPECS = [
    Spec("fin.revenue.total", ("Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax")),
    Spec("fin.revenue.automotive_sales", REV, PS, ("AutomotiveSalesMember",)),
    Spec("fin.revenue.regulatory_credits", REV, PS, ("AutomotiveRegulatoryCreditsMember",)),
    Spec("fin.revenue.automotive_leasing", REV, PS, ("AutomotiveLeasingMember",)),
    Spec("fin.revenue.energy", REV, PS, ("EnergyGenerationAndStorageMember", "EnergyGenerationAndStorageSegmentMember")),
    Spec("fin.revenue.services", REV, PS, ("ServicesAndOtherMember",)),
    Spec("fin.revenue.region", ("Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"), GEO, ("US",), entity="US"),
    Spec("fin.revenue.region", ("Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"), GEO, ("CN",), entity="CN"),
    Spec("fin.cost.total", COST),
    Spec("fin.cost.automotive_sales", COST, PS, ("AutomotiveSalesMember",)),
    Spec("fin.cost.automotive_leasing", COST, PS, ("AutomotiveLeasingMember",)),
    Spec("fin.cost.energy", COST, PS, ("EnergyGenerationAndStorageMember", "EnergyGenerationAndStorageSegmentMember")),
    Spec("fin.cost.services", COST, PS, ("ServicesAndOtherMember",)),
    Spec("fin.gross_profit", ("GrossProfit",)),
    Spec("fin.operating_income", ("OperatingIncomeLoss",)),
    Spec("fin.net_income", ("NetIncomeLoss",)),
    Spec("fin.rd_expense", ("ResearchAndDevelopmentExpense",)),
    Spec("fin.sga_expense", ("SellingGeneralAndAdministrativeExpense",)),
    Spec("fin.operating_cash_flow", ("NetCashProvidedByUsedInOperatingActivities",)),
    Spec("fin.capex", ("PaymentsToAcquirePropertyPlantAndEquipment",)),
    Spec("fin.cash", ("CashAndCashEquivalentsAtCarryingValue",), instant=True),
    Spec("fin.short_term_investments", ("ShortTermInvestments",), instant=True),
]
SHARES = "EntityCommonStockSharesOutstanding"   # 封面上的总股数（dei 命名空间）
CONCEPTS = {c for s in SPECS for c in s.concepts} | {SHARES}


# ---------------------------------------------------------------- 解析实例文件
def parse_instance(xml: bytes) -> list[dict]:
    """XBRL 实例 → [{concept, axis, member, start, end, value}]，只保留需要的概念、无维度或单一维度的事实。"""
    root = ET.fromstring(xml)
    contexts: dict[str, tuple[date | None, date, str, str] | None] = {}
    for c in root.iter(f"{XBRLI}context"):
        period = c.find(f"{XBRLI}period")
        start = period.findtext(f"{XBRLI}startDate")
        end = period.findtext(f"{XBRLI}endDate") or period.findtext(f"{XBRLI}instant")
        dims = [(m.get("dimension"), (m.text or "").strip()) for m in c.iter(f"{XBRLDI}explicitMember")]
        if c.find(f".//{XBRLDI}typedMember") is not None or len(dims) > 1:
            contexts[c.get("id")] = None
            continue
        axis, member = dims[0] if dims else ("", "")
        if axis and axis not in AXES:
            contexts[c.get("id")] = None
            continue
        contexts[c.get("id")] = (date.fromisoformat(start) if start else None, date.fromisoformat(end.strip()),
                                 axis, member.split(":")[-1])
    facts = []
    seen = set()
    for el in root:
        if not isinstance(el.tag, str) or "}" not in el.tag:
            continue
        concept = el.tag.split("}")[1]
        if concept not in CONCEPTS or not (el.text or "").strip():
            continue
        ctx = contexts.get(el.get("contextRef") or "")
        if not ctx:
            continue
        start, end, axis, member = ctx
        key = (concept, axis, member, start, end)
        if key in seen:
            continue
        seen.add(key)
        facts.append({"concept": concept, "axis": axis, "member": member, "start": start, "end": end,
                      "value": Decimal(el.text.strip())})
    return facts


# ---------------------------------------------------------------- 推算单季度
def quarter_end(y: int, q: int) -> date:
    return (date(y, 3 * q, 28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def quarter_start(y: int, q: int) -> date:
    return date(y, 3 * q - 2, 1)


def derive_quarters(periods: dict[tuple[date | None, date], Decimal], years: range) -> dict[date, tuple[Decimal, bool]]:
    """{(start, end): value} → {季度末: (单季值, 是否由累计值推算)}。"""
    out: dict[date, tuple[Decimal, bool]] = {}
    for y in years:
        jan1 = date(y, 1, 1)
        for q in range(1, 5):
            end = quarter_end(y, q)
            direct = periods.get((quarter_start(y, q), end))
            if direct is not None:
                out[end] = (direct, False)
                continue
            cum = periods.get((jan1, end))
            prev = Decimal(0) if q == 1 else periods.get((jan1, quarter_end(y, q - 1)))
            if prev is None and q > 1:
                # 上一季累计值缺失时，用已推出的各季相加
                parts = [out.get(quarter_end(y, k)) for k in range(1, q)]
                prev = sum((p[0] for p in parts), Decimal(0)) if all(parts) else None
            if cum is not None and prev is not None:
                out[end] = (cum - prev, True)
    return out


def latest_by_period(rows: list[dict]) -> dict[tuple[date | None, date], Decimal]:
    """同一期间多份财报都有时，取最新申报的值（重述以新为准）。rows 需按 filed 升序。"""
    out: dict[tuple[date | None, date], Decimal] = {}
    for r in rows:
        out[(r["period_start"], r["period_end"])] = r["value"]
    return out


class SecFinancials(Collector):
    name = "sec_financials"
    source_id = "sec_edgar"
    description = "季度财务：收入（按业务、按地区）、成本、利润、现金流（SEC 10-Q/10-K XBRL）"
    interval = timedelta(hours=6)

    def run(self, ctx: RunContext) -> str:
        ua = get_settings().sec_user_agent
        if not ua or "@" not in ua:
            raise Skipped("SEC 要求 User-Agent 带联系邮箱：请在 .env 设置 SEC_USER_AGENT")
        headers = {"User-Agent": ua}
        subs = json.loads(ctx.fetch(SUBMISSIONS, headers=headers, min_interval=0.2).text)
        recent = subs["filings"]["recent"]
        done = {r["accn"] for r in ctx.conn.execute("select distinct accn from sec_xbrl_facts")}
        new_filings = []
        for i, form in enumerate(recent["form"]):
            filed = date.fromisoformat(recent["filingDate"][i])
            if form not in ("10-Q", "10-K") or filed.year < FIRST_YEAR:
                continue
            accn = recent["accessionNumber"][i]
            if accn in done and not ctx.force:
                continue
            folder = f"{ARCHIVE}/{accn.replace('-', '')}"
            idx = json.loads(ctx.fetch(f"{folder}/index.json", headers=headers, min_interval=0.2).text)
            names = [it["name"] for it in idx["directory"]["item"]]
            inst = [n for n in names if n.endswith("_htm.xml")] or [
                n for n in names if n.endswith(".xml") and n != "FilingSummary.xml"
                and not re.search(r"_(cal|def|lab|pre)\.xml$", n)]
            if not inst:
                continue
            snap = ctx.fetch(f"{folder}/{inst[0]}", headers=headers, min_interval=0.2, timeout=180)
            facts = parse_instance(snap.content)
            ctx.conn.execute("delete from sec_xbrl_facts where accn=%s", (accn,))
            with ctx.conn.cursor() as cur:
                cur.executemany(
                    """insert into sec_xbrl_facts (accn, form, filed, concept, axis, member, period_start, period_end, value)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,%s) on conflict do nothing""",
                    [(accn, form, filed, f["concept"], f["axis"], f["member"], f["start"], f["end"], f["value"])
                     for f in facts])
            new_filings.append((form, filed, snap))

        if not new_filings and not ctx.force:
            return "没有新的财报"
        n = self.derive(ctx)
        for form, filed, snap in new_filings:
            self.earnings_event(ctx, form, filed, snap)
        latest = max((f for _, f, _ in new_filings), default=None)
        return f"解析 {len(new_filings)} 份财报，写入 {n} 个季度数值" + (f"，最新申报 {latest}" if latest else "")

    def derive(self, ctx: RunContext) -> int:
        years = range(FIRST_YEAR, date.today().year + 1)
        written = 0
        results: dict[tuple[str, str], dict[date, tuple[Decimal, bool]]] = {}
        for spec in SPECS:
            merged: dict[tuple[date | None, date], Decimal] = {}
            # 概念和成员按优先级：先用后面的，再用前面的覆盖，同一期间以排在前面的为准
            for concept in reversed(spec.concepts):
                for member in reversed(spec.members):
                    rows = ctx.conn.execute(
                        """select period_start, period_end, value from sec_xbrl_facts
                           where concept=%s and axis=%s and member=%s order by filed, accn""",
                        (concept, spec.axis, member)).fetchall()
                    merged.update(latest_by_period(rows))
            if spec.instant:
                q = {end: (v, False) for (start, end), v in merged.items()
                     if start is None and (end.month, end.day) in ((3, 31), (6, 30), (9, 30), (12, 31))
                     and end.year >= FIRST_YEAR}
            else:
                q = derive_quarters(merged, years)
            results[(spec.metric, spec.entity)] = q

        # 其他地区 = 总收入 − 美国 − 中国
        total = results.get(("fin.revenue.total", "global"), {})
        us, cn = results.get(("fin.revenue.region", "US"), {}), results.get(("fin.revenue.region", "CN"), {})
        results[("fin.revenue.region", "rest_of_world")] = {
            e: (total[e][0] - us[e][0] - cn[e][0], True) for e in total if e in us and e in cn}

        # 封面总股数：时点为封面日期，不是季度末
        for row in ctx.conn.execute(
                """select distinct on (period_end) period_end, value from sec_xbrl_facts
                   where concept=%s and axis='' and period_start is null order by period_end, filed desc""", (SHARES,)):
            if ctx.observe("shares.outstanding", "global", row["period_end"], row["value"], "shares",
                           confidence="official", source_url=FILINGS_URL, note="10-Q / 10-K 封面"):
                written += 1

        for (metric, entity), q in results.items():
            for end, (value, derived) in sorted(q.items()):
                qn = (end.month - 1) // 3 + 1
                start = quarter_start(end.year, qn)
                note = None
                if derived and metric != "fin.revenue.region":
                    note = "由全年减前三季度推算" if qn == 4 else "由年初至今累计值相减推算"
                if ctx.observe(metric, entity, end, value, "USD", confidence="official",
                               period_start=start, period_end=end, note=note,
                               source_url=FILINGS_URL):
                    written += 1
        return written

    @staticmethod
    def earnings_event(ctx: RunContext, form: str, filed: date, snap) -> None:
        row = ctx.conn.execute(
            """select period_end, max(value) filter (where metric_key='fin.revenue.total') rev,
                      max(value) filter (where metric_key='fin.operating_income') op
               from observations where metric_key in ('fin.revenue.total','fin.operating_income')
                 and period_end < %s and source_id='sec_edgar'
               group by period_end order by period_end desc limit 1""", (filed,)).fetchone()
        if not row or row["rev"] is None:
            return
        end = row["period_end"]
        label = f"{end.year} Q{(end.month - 1) // 3 + 1}"
        op = f"，营业利润 {row['op'] / Decimal(1e8):,.0f} 亿美元" if row["op"] is not None else ""
        ctx.event("earnings", "global", filed, f"{label} 财报（{form}）：收入 {row['rev'] / Decimal(1e8):,.0f} 亿美元{op}",
                  source_url=snap.url)
