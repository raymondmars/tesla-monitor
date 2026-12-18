"""季度更新信（Shareholder Update）：财报 8-K 的附件 99.1。

更新信里有几项 10-Q 没有、但 2025 CEO 薪酬方案要用的数字，口径与薪酬方案一致：
  - 调整后 EBITDA（百万美元）
  - 累计交付（百万辆，含投入商业运营的无人驾驶 Robotaxi），2025 年第三季度起披露
  - FSD 活跃订阅（百万，含一次性买断，不含免费试用），2025 年第三季度起披露
每封信的汇总表给出最近五个季度。同一季度以最新一封信为准（会按新口径重述），
所以按发布时间从旧到新处理。

财报 8-K 和产量交付 8-K 的条目都是 2.02，靠附件标题里的 "Update" 区分。
"""

from __future__ import annotations

import html
import json
import re
from datetime import date, timedelta
from decimal import Decimal

from ..base import Collector, RunContext, Skipped
from ..config import get_settings
from .sec_deliveries import ARCHIVE, SUBMISSIONS

FIRST_YEAR = 2019
QUARTER = re.compile(r"\bQ([1-4])[-–]\s?(\d{4})\b")
NUMBER = r"(\(?-?[\d,]*\.?\d+\)?|—|–|-)"

# (指标, 行标题正则, 单位, 换算系数)
ROWS = (
    ("fin.adjusted_ebitda", r"Adjusted EBITDA\s*(?:\(\d\)\s*)*", "USD", Decimal(1_000_000)),
    ("award.vehicles_delivered", r"Cumulative deliveries\s*(?:\(\d\)\s*)*\(all-time; mil\)\s*", "vehicles", Decimal(1_000_000)),
    ("fsd.subscribers.active", r"Active FSD Subscriptions\s*(?:\(\d\)\s*)*\(mil\)\s*", "subscribers", Decimal(1_000_000)),
)


def html_text(raw: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html.unescape(raw))
    return re.sub(r"\s+", " ", html.unescape(text))


def quarter_end(q: int, year: int) -> date:
    return (date(year, 3 * q, 1) + timedelta(days=32)).replace(day=1) - timedelta(days=1)


def to_number(token: str) -> Decimal | None:
    if token in ("—", "–", "-"):
        return None
    neg = token.startswith("(") or token.startswith("-")
    v = Decimal(token.strip("()-").replace(",", ""))
    return -v if neg else v


def parse_update(text: str) -> dict[str, dict[date, Decimal]]:
    """更新信全文 → {指标: {季度末: 数值}}。表头取汇总表里最先出现的五个连续季度。"""
    head = re.search(r"(?:Q[1-4][-–]\s?\d{4}\s+){4}Q[1-4][-–]\s?\d{4}", text)
    if not head:
        return {}
    quarters = [quarter_end(int(q), int(y)) for q, y in QUARTER.findall(head.group(0))]
    out: dict[str, dict[date, Decimal]] = {}
    for metric, label, _unit, scale in ROWS:
        m = re.search(label + r"\s+" + r"\s+".join([NUMBER] * len(quarters)), text[head.start():])
        if not m:
            continue
        values = {}
        for end, token in zip(quarters, m.groups()):
            v = to_number(token)
            if v is not None:
                values[end] = v * scale
        if values:
            out[metric] = values
    return out


class SecQuarterlyUpdate(Collector):
    name = "sec_update"
    source_id = "sec_edgar"
    description = "季度更新信：调整后 EBITDA、累计交付、FSD 活跃订阅（SEC 8-K 附件 99.1）"
    interval = timedelta(hours=6)

    def run(self, ctx: RunContext) -> str:
        ua = get_settings().sec_user_agent
        if not ua or "@" not in ua:
            raise Skipped("SEC 要求 User-Agent 带联系邮箱：请在 .env 设置 SEC_USER_AGENT")
        headers = {"User-Agent": ua}
        recent = json.loads(ctx.fetch(SUBMISSIONS, headers=headers, min_interval=0.2).text)["filings"]["recent"]
        done = {r["accn"] for r in ctx.conn.execute("select accn from sec_update_letters")}
        todo = []
        for i, form in enumerate(recent["form"]):
            filed = date.fromisoformat(recent["filingDate"][i])
            # 产量交付 8-K 在季度结束后第一个月的头几天，财报 8-K 在月底前后
            if form != "8-K" or "2.02" not in recent["items"][i] or filed.year < FIRST_YEAR:
                continue
            if filed.month in (1, 4, 7, 10) and filed.day <= 10:
                continue
            accn = recent["accessionNumber"][i]
            if accn in done and not ctx.force:
                continue
            todo.append((filed, accn))

        parsed = []
        for filed, accn in sorted(todo):
            acc = accn.replace("-", "")
            idx = json.loads(ctx.fetch(f"{ARCHIVE}/{acc}/index.json", headers=headers, min_interval=0.2).text)
            # 附件命名不统一：exhibit991.htm / exhbit991.htm / tsla-ex991_340.htm / exhibit.htm
            names = [it["name"] for it in idx["directory"]["item"]
                     if it["name"].endswith((".htm", ".html")) and not re.match(r"R\d+\.htm$|tsla-(8k_)?\d{8}\.htm$", it["name"])]
            names.sort(key=lambda n: "99" not in n)
            for name in names:
                snap = ctx.fetch(f"{ARCHIVE}/{acc}/{name}", headers=headers, min_interval=0.2)
                text = html_text(snap.text)
                title = re.search(r"Q[1-4](?: and FY ?)? ?\d{4} Update", text[:500])
                if not title:
                    continue
                rows = 0
                for metric, values in parse_update(text).items():
                    unit = next(u for k, _l, u, _s in ROWS if k == metric)
                    for end, value in values.items():
                        start = date(end.year, end.month - 2, 1)
                        note = "季度更新信以百万为单位、一位小数披露" if metric != "fin.adjusted_ebitda" else None
                        if ctx.observe(metric, "global", end, value, unit, confidence="official", snapshot=snap,
                                       period_start=start, period_end=end, note=note):
                            rows += 1
                ctx.conn.execute(
                    """insert into sec_update_letters (accn, filed, title, url, parsed_rows) values (%s,%s,%s,%s,%s)
                       on conflict (accn) do update set parsed_rows = excluded.parsed_rows""",
                    (accn, filed, title.group(0), snap.url, rows))
                parsed.append(title.group(0))
                break
            else:
                # 不是更新信（如其他业绩相关公告），记下来以后不再下载
                ctx.conn.execute(
                    "insert into sec_update_letters (accn, filed, url) values (%s,%s,%s) on conflict do nothing",
                    (accn, filed, f"{ARCHIVE}/{acc}/"))
        if not parsed:
            return "没有新的季度更新信"
        return f"解析 {len(parsed)} 封更新信，最新：{parsed[-1]}"
