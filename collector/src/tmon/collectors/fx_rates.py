"""汇率（欧洲央行参考汇率，经 Frankfurter API），用于把各国价格折算成美元。"""

from __future__ import annotations

import json
from datetime import date, timedelta

from ..base import Collector, RunContext


class FxRates(Collector):
    name = "fx_rates"
    source_id = "frankfurter"
    description = "每日汇率（1 美元兑各币种）"
    interval = timedelta(hours=12)

    def run(self, ctx: RunContext) -> str:
        currencies = sorted({r["currency"] for r in ctx.conn.execute(
            "select distinct currency from entities where currency is not null and currency <> 'USD'")})
        snap = ctx.fetch("https://api.frankfurter.dev/v1/latest?base=USD&symbols=" + ",".join(currencies))
        data = json.loads(snap.text)
        day = date.fromisoformat(data["date"])
        n = 0
        for cur, rate in data["rates"].items():
            ctx.conn.execute(
                "insert into fx_rates (date, currency, per_usd) values (%s,%s,%s) "
                "on conflict (date, currency) do update set per_usd = excluded.per_usd", (day, cur, rate))
            n += 1
        ctx.conn.execute("insert into fx_rates (date, currency, per_usd) values (%s,'USD',1) "
                         "on conflict do nothing", (day,))
        ctx.rows_written += n
        missing = sorted(set(currencies) - set(data["rates"]))
        return f"{day} 共 {n} 个币种" + (f"；欧洲央行不提供：{', '.join(missing)}" if missing else "")
