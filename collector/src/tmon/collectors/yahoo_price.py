"""TSLA 每日收盘价：Yahoo Finance 的公开行情接口（非官方，v8/finance/chart）。

只取收盘价，市值在网站上用「收盘价 × 最近一次财报封面的总股数」计算。
当天的数据要等美股收盘（纽约时间 16:00）后才写入，避免把盘中价格当成收盘价。
"""

from __future__ import annotations

import json
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from ..base import Collector, RunContext

SYMBOL = "TSLA"
CHART = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1={p1}&period2={p2}&interval=1d"
PAGE = "https://finance.yahoo.com/quote/TSLA/history/"
BACKFILL_FROM = date(2025, 1, 1)   # 薪酬方案按六个月平均市值衡量，回填到授予日（2025-09）之前
NY = ZoneInfo("America/New_York")
# 固定的通用 UA，不带任何个人信息
HEADERS = {"User-Agent": "tesla-monitor/0.1"}


def parse_chart(payload: dict, now: datetime) -> dict[date, float]:
    """chart 接口 JSON → {交易日: 收盘价}。未收盘的当天不返回。"""
    result = (payload.get("chart") or {}).get("result") or []
    if not result:
        return {}
    r = result[0]
    stamps = r.get("timestamp") or []
    closes = ((r.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    ny_now = now.astimezone(NY)
    out = {}
    for ts, close in zip(stamps, closes):
        if close is None:
            continue
        d = datetime.fromtimestamp(ts, timezone.utc).astimezone(NY).date()
        if d > ny_now.date() or (d == ny_now.date() and ny_now.time() < time(16, 30)):
            continue
        out[d] = round(float(close), 4)
    return out


class YahooPrice(Collector):
    name = "yahoo_price"
    source_id = "yahoo"
    description = "TSLA 每日收盘价（Yahoo Finance 公开行情接口）"
    interval = timedelta(hours=6)

    def run(self, ctx: RunContext) -> str:
        last = ctx.conn.execute(
            "select max(as_of)::date d from observations where metric_key='market.share_price' and source_id='yahoo'").fetchone()
        start = BACKFILL_FROM if (ctx.force or not last or not last["d"]) else last["d"] - timedelta(days=7)
        p1 = int(datetime.combine(start, time(), timezone.utc).timestamp())
        p2 = int(datetime.now(timezone.utc).timestamp())
        snap = ctx.fetch(CHART.format(symbol=SYMBOL, p1=p1, p2=p2), headers=HEADERS, min_interval=1.0)
        prices = parse_chart(json.loads(snap.text), datetime.now(timezone.utc))
        new = 0
        for d, close in sorted(prices.items()):
            if ctx.observe("market.share_price", "global", d, close, "USD", confidence="third_party",
                           snapshot=snap, source_url=PAGE):
                new += 1
        if not prices:
            return "接口没有返回价格"
        last_day = max(prices)
        return f"新增 {new} 个交易日，最新 {last_day} 收盘 {prices[last_day]} 美元"
