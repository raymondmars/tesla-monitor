"""各国新车登记（上牌）数据。

荷兰 RDW：开放数据 API，从 2023 年起回填（更早年份因车辆出口注销而明显低估）；当月数据随上牌实时增长。
德国 KBA：每月一个 FZ10 Excel 文件，从 2022-01 起回填。
英国 SMMT：网页只有最新一个月（品牌、总量、纯电前十车型），历史从开始采集时累积。
挪威 OFV：网页有上月前 30 车型明细、本月至今与年初至今的品牌数据。
"""

from __future__ import annotations

import io
import json
import re
from datetime import date, timedelta
from typing import Any

import httpx
import openpyxl
from selectolax.lexbor import LexborHTMLParser as HTMLParser

from ..base import Collector, RunContext, Skipped, Snapshot

MODEL_KEYS = {"model y": "model_y", "model 3": "model_3"}


def month_end(d: date) -> date:
    return (d.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def model_key(name: str) -> str:
    """'MODEL Y PREMIUM AWD' / 'TESLA\xa0MODEL 3' / 'Tesla Model Y' → model_y / model_3 / other"""
    n = re.sub(r"\s+", " ", name.replace("\xa0", " ")).strip().lower()
    n = re.sub(r"^tesla ", "", n)
    for prefix, key in MODEL_KEYS.items():
        if n.startswith(prefix):
            return key
    return "other"


def to_int(s: Any) -> int | None:
    if isinstance(s, (int, float)):
        return int(s)
    digits = re.sub(r"[^\d]", "", str(s or ""))
    return int(digits) if digits else None


def write_month(ctx: RunContext, country: str, month: date, *, tesla: int | None, models: dict[str, int] | None,
                market: int | None, snap: Snapshot, as_of: date | None = None, note: str | None = None) -> None:
    """写入某国某月的登记数。as_of 默认月末；当月未结束时传入实际日期。"""
    kw = dict(confidence="official", snapshot=snap, period_start=month, period_end=month_end(month), note=note)
    at = as_of or month_end(month)
    if tesla is not None:
        ctx.observe("registrations.tesla", country, at, tesla, "vehicles", **kw)
    for key in ("model_y", "model_3", "other"):
        if models and key in models:
            ctx.observe(f"registrations.tesla_{key}", country, at, models[key], "vehicles", **kw)
    if market is not None:
        ctx.observe("registrations.market", country, at, market, "vehicles", **kw)


def done_months(ctx: RunContext, country: str) -> set[date]:
    rows = ctx.conn.execute(
        """select period_start from observations where metric_key='registrations.tesla' and entity_id=%s
           and source_id=%s and as_of::date >= period_end""", (country, ctx.source_id)).fetchall()
    return {r["period_start"] for r in rows}


# ---------------------------------------------------------------- 荷兰
RDW = "https://opendata.rdw.nl/resource/m9d7-ebf2.json"
# 首次登记日期 = 在荷兰首次登记日期 → 新车（排除二手进口）
RDW_NEW = "datum_eerste_toelating_dt>='{since}' AND datum_eerste_toelating=datum_eerste_tenaamstelling_in_nederland"


class RegistrationsNL(Collector):
    name = "reg_nl"
    source_id = "rdw"
    description = "荷兰新车登记（RDW 开放数据），按月、按车型"
    interval = timedelta(days=1)
    # 开放数据只保留仍在登记册中的车辆，出口或报废的车会逐渐消失，越早的年份低估越多。
    # 2023 年起与官方公布的年度总量相差 1~3%，更早的偏差过大，不采用。
    since = "2023-01-01"

    def run(self, ctx: RunContext) -> str:
        where = RDW_NEW.format(since=self.since)
        tesla_url = str(httpx.URL(RDW, params={
            "$select": "date_trunc_ym(datum_eerste_toelating_dt) as ym, handelsbenaming, count(*) as n",
            "$where": f"merk='TESLA' AND {where}", "$group": "ym, handelsbenaming", "$limit": "50000"}))
        market_url = str(httpx.URL(RDW, params={
            "$select": "date_trunc_ym(datum_eerste_toelating_dt) as ym, count(*) as n",
            "$where": f"voertuigsoort='Personenauto' AND {where}", "$group": "ym", "$limit": "50000"}))
        t_snap = ctx.fetch(tesla_url, timeout=300)
        m_snap = ctx.fetch(market_url, timeout=300)
        if not (t_snap.changed or m_snap.changed) and not ctx.force:
            return "unchanged"
        models: dict[date, dict[str, int]] = {}
        for r in json.loads(t_snap.text):
            m = date.fromisoformat(r["ym"][:10])
            d = models.setdefault(m, {"model_y": 0, "model_3": 0, "other": 0})
            d[model_key(r.get("handelsbenaming") or "")] += int(r["n"])
        market = {date.fromisoformat(r["ym"][:10]): int(r["n"]) for r in json.loads(m_snap.text)}
        today = date.today()
        for m in sorted(models):
            if m > today:
                continue  # 偶有未来日期的错误记录
            partial = m.year == today.year and m.month == today.month
            write_month(ctx, "NL", m, tesla=sum(models[m].values()), models=models[m], market=market.get(m),
                        snap=t_snap, as_of=today if partial else None, note=f"截至 {today}，当月未结束" if partial else None)
        span = f"{min(models):%Y-%m}~{max(models):%Y-%m}" if models else "无"
        return f"荷兰 {len(models)} 个月（{span}）"


# ---------------------------------------------------------------- 德国
KBA = "https://www.kba.de/SharedDocs/Downloads/DE/Statistik/Fahrzeuge/FZ10/fz10_{y}_{m:02d}.xlsx?__blob=publicationFile"


def parse_kba(content: bytes) -> dict[str, Any]:
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = next(w for w in wb.worksheets if w.title.replace(" ", "").upper().startswith("FZ10"))
    models: dict[str, int] = {"model_y": 0, "model_3": 0, "other": 0}
    tesla = market = None
    in_tesla = False
    for r in ws.iter_rows(values_only=True):
        brand = (r[1] or "").strip().upper() if isinstance(r[1], str) else ""
        if brand:
            in_tesla = brand == "TESLA"
        if brand == "TESLA ZUSAMMEN":
            tesla = to_int(r[3]) or 0
        elif brand == "NEUZULASSUNGEN INSGESAMT":
            market = to_int(r[3])
        elif in_tesla and isinstance(r[2], str) and r[2].strip():
            models[model_key(r[2])] += to_int(r[3]) or 0  # '-' 表示 0
    if tesla is None:
        raise ValueError("KBA 文件里没有 TESLA ZUSAMMEN 行")
    return {"tesla": tesla, "models": models, "market": market}


class RegistrationsDE(Collector):
    name = "reg_de"
    source_id = "kba"
    description = "德国新车登记（KBA FZ10 月报），按车型"
    interval = timedelta(days=1)
    first = date(2022, 1, 1)

    def run(self, ctx: RunContext) -> str:
        have = set() if ctx.force else done_months(ctx, "DE")
        today = date.today()
        m, written, missing = self.first, [], []
        while m < today.replace(day=1):
            if m not in have:
                try:
                    snap = ctx.fetch(KBA.format(y=m.year, m=m.month), min_interval=1.0, timeout=120)
                except httpx.HTTPStatusError as e:
                    if e.response.status_code != 404:
                        raise
                    missing.append(f"{m:%Y-%m}")  # 尚未发布
                else:
                    d = parse_kba(snap.content)
                    write_month(ctx, "DE", m, tesla=d["tesla"], models=d["models"], market=d["market"], snap=snap)
                    written.append(m)
            m = (m.replace(day=28) + timedelta(days=4)).replace(day=1)
        if not written:
            return "unchanged" if not missing else f"无新数据（{', '.join(missing)} 尚未发布）"
        return f"德国写入 {len(written)} 个月（至 {max(written):%Y-%m}）" + (f"；未发布：{', '.join(missing)}" if missing else "")


# ---------------------------------------------------------------- 英国
SMMT = "https://www.smmt.co.uk/vehicle-data/car-registrations/"
MONTHS_EN = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august", "september",
     "october", "november", "december"], 1)}


def _rows(table) -> list[list[str]]:
    return [[c.text(strip=True) for c in tr.css("td,th")] for tr in table.css("tr")]


def parse_smmt(html: str, today: date) -> dict[str, Any]:
    doc = HTMLParser(html)
    tables = [_rows(t) for t in doc.css("table")]
    brand = next(t for t in tables if t and t[0] and len(t) > 1 and t[1] and t[1][0].upper() == "MARQUE"
                 and t[0][1].lower() in MONTHS_EN)
    month_no = MONTHS_EN[brand[0][1].lower()]
    year = to_int(brand[1][1])
    tesla_row = next(r for r in brand if r and r[0].lower() == "tesla")
    market_tab = next(t for t in tables if t and len(t[0]) > 1 and t[0][1].lower() == brand[0][1].lower()
                      and any(r and r[0].lower() == "total" for r in t))
    market = to_int(next(r for r in market_tab if r and r[0].lower() == "total")[1])
    models: dict[str, int] = {}
    bev = next((t for t in tables if t and len(t[0]) > 1 and "bev top" in t[0][1].lower()), None)
    for r in bev or []:
        if len(r) >= 3 and r[1].replace("\xa0", " ").upper().startswith("TESLA"):
            k = model_key(r[1])
            models[k] = models.get(k, 0) + (to_int(r[2]) or 0)
    tesla = to_int(tesla_row[1])
    if models and tesla is not None:
        models["other"] = max(tesla - sum(models.values()), 0)
    return {"month": date(year, month_no, 1), "tesla": tesla, "models": models or None, "market": market,
            "prev_year": to_int(tesla_row[3])}


class RegistrationsUK(Collector):
    name = "reg_uk"
    source_id = "smmt"
    description = "英国新车登记（SMMT），最新一个月"
    interval = timedelta(days=1)

    def run(self, ctx: RunContext) -> str:
        snap = ctx.fetch(SMMT)
        if not snap.changed and not ctx.force:
            return "unchanged"
        d = parse_smmt(snap.text, date.today())
        note = "车型拆分来自纯电前十榜，未上榜车型计入其他" if d["models"] else None
        write_month(ctx, "GB", d["month"], tesla=d["tesla"], models=d["models"], market=d["market"], snap=snap, note=note)
        # 同页给出去年同月，顺便补上
        last_year = d["month"].replace(year=d["month"].year - 1)
        if d["prev_year"] is not None:
            write_month(ctx, "GB", last_year, tesla=d["prev_year"], models=None, market=None, snap=snap,
                        note="来自次年同月报告的对比数")
        return f"英国 {d['month']:%Y-%m}：特斯拉 {d['tesla']:,}，市场 {d['market']:,}"


# ---------------------------------------------------------------- 挪威
OFV = "https://ofv.no/statistikk"
MONTHS_NO = {m: i for i, m in enumerate(
    ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september",
     "oktober", "november", "desember"], 1)}
DATE_NO = re.compile(r"(\d{1,2})\.\s*(" + "|".join(MONTHS_NO) + r")\s+(\d{4})", re.I)


def parse_ofv(html: str) -> dict[str, Any]:
    doc = HTMLParser(html)
    out: dict[str, Any] = {}
    for t in doc.css("table"):
        cap = t.css_first("caption")
        cap_text = re.sub(r"\s+", " ", cap.text(separator=" ", strip=True)) if cap else ""
        rows = [[c.text(strip=True) for c in tr.css("td,th")] for tr in t.css("tbody tr")]
        if "modellkombinasjonene" in cap_text:
            m = re.search(r"i\s*(" + "|".join(MONTHS_NO) + r")\s*(\d{4})", cap_text, re.I)
            month = date(int(m.group(2)), MONTHS_NO[m.group(1).lower()], 1)
            models = {"model_y": 0, "model_3": 0, "other": 0}
            for r in rows:
                if len(r) >= 3 and r[1].lower().startswith("tesla"):
                    models[model_key(r[1])] += to_int(r[2]) or 0
            out["prev"] = {"month": month, "models": models}
        elif "Førstegangsregistrerte nye, bruktimporterte" in cap_text or "bruktimporterte" in cap_text:
            for r in rows:
                if r and r[0].lower().startswith("førstegangsregistrerte nye"):
                    out.setdefault("prev_market", to_int(r[1]))
        elif "Hittil denne måneden" in cap_text or "hittil denne måneden" in cap_text:
            dates = DATE_NO.findall(cap_text)
            last = dates[0] if dates else None
            for r in rows:
                if r and r[0].lower() == "tesla" and len(r) >= 6:
                    out["mtd"] = to_int(r[3])
                    out["ytd"] = to_int(r[5])
            if last:
                out["as_of"] = date(int(last[2]), MONTHS_NO[last[1].lower()], int(last[0]))
    return out


class RegistrationsNO(Collector):
    name = "reg_no"
    source_id = "ofv"
    description = "挪威新车登记（OFV），上月车型明细 + 本月至今"
    interval = timedelta(days=1)

    def run(self, ctx: RunContext) -> str:
        snap = ctx.fetch(OFV)
        if not snap.changed and not ctx.force:
            return "unchanged"
        d = parse_ofv(snap.text)
        if "prev" not in d:
            raise Skipped("OFV 页面结构变化：找不到车型表")
        p = d["prev"]
        write_month(ctx, "NO", p["month"], tesla=sum(p["models"].values()), models=p["models"],
                    market=d.get("prev_market"), snap=snap, note="品牌合计 = 前 30 车型中的特斯拉车型之和")
        msg = f"挪威 {p['month']:%Y-%m}：特斯拉 {sum(p['models'].values()):,}"
        if d.get("mtd") is not None and d.get("as_of"):
            cur = d["as_of"].replace(day=1)
            write_month(ctx, "NO", cur, tesla=d["mtd"], models=None, market=None, snap=snap, as_of=d["as_of"],
                        note=f"截至 {d['as_of']}，当月未结束")
            msg += f"；本月至 {d['as_of']:%m-%d} {d['mtd']:,}"
        return msg
