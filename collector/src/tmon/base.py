"""采集框架：每个数据源一个 Collector。

一次运行的流程：
  fetch() 抓取并存原始快照 → 内容哈希没变就标记 unchanged 并结束
  → parse 写入 observations / events 等 → 记录 collector_runs。
"""

from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, ClassVar

import httpx
import psycopg
from psycopg.types.json import Jsonb

from .config import get_settings


class Blocked(Exception):
    """目标站点拒绝自动访问（403/429 或反爬页面）。不重试、不绕过，交给手工录入。"""


class Skipped(Exception):
    """缺少必要配置等原因，本次不运行。"""


@dataclass
class Snapshot:
    id: int
    url: str
    status: int
    content: bytes
    content_hash: str
    changed: bool  # 与同一 URL 上一次成功快照相比内容是否变化

    @property
    def text(self) -> str:
        return self.content.decode("utf-8", errors="replace")


@dataclass
class RunContext:
    conn: psycopg.Connection
    collector: str
    source_id: str
    force: bool = False
    snapshots: list[Snapshot] = field(default_factory=list)
    rows_written: int = 0
    _client: httpx.Client | None = None
    _last_request: float = 0.0

    # ---------- 抓取与快照 ----------
    def fetch(self, url: str, *, headers: dict[str, str] | None = None,
              min_interval: float = 0.0, timeout: float = 60.0) -> Snapshot:
        settings = get_settings()
        if self._client is None:
            self._client = httpx.Client(follow_redirects=True, timeout=timeout,
                                        headers={"User-Agent": settings.http_user_agent})
        wait = min_interval - (time.monotonic() - self._last_request)
        if wait > 0:
            time.sleep(wait)
        resp = self._client.get(url, headers=headers or {})
        self._last_request = time.monotonic()
        body = resp.content
        if resp.status_code in (401, 403, 429) or _looks_like_bot_wall(body):
            self._store(url, resp.status_code, body)
            raise Blocked(f"{url} 返回 {resp.status_code}，站点拒绝自动访问")
        resp.raise_for_status()
        snap = self._store(url, resp.status_code, body)
        self.snapshots.append(snap)
        return snap

    def _store(self, url: str, status: int, body: bytes) -> Snapshot:
        settings = get_settings()
        digest = hashlib.sha256(body).hexdigest()
        prev = self.conn.execute(
            "select content_hash from snapshots where source_id=%s and url=%s and http_status=200 "
            "order by fetched_at desc limit 1", (self.source_id, url)).fetchone()
        changed = prev is None or prev["content_hash"] != digest
        storage_key = None
        if status == 200 and changed:
            day = datetime.now(timezone.utc).strftime("%Y/%m/%d")
            storage_key = f"{self.source_id}/{day}/{digest[:16]}{_ext(url)}"
            path: Path = settings.snapshot_dir / storage_key
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
        elif status == 200:
            row = self.conn.execute(
                "select storage_key from snapshots where content_hash=%s and storage_key is not null "
                "order by fetched_at desc limit 1", (digest,)).fetchone()
            storage_key = row["storage_key"] if row else None
        row = self.conn.execute(
            "insert into snapshots (source_id, url, http_status, content_hash, storage_key, bytes) "
            "values (%s,%s,%s,%s,%s,%s) returning id",
            (self.source_id, url, status, digest, storage_key, len(body))).fetchone()
        return Snapshot(row["id"], url, status, body, digest, changed)

    # ---------- 写入 ----------
    def observe(self, metric_key: str, entity_id: str, as_of: date | datetime, value: Any, unit: str, *,
                confidence: str, snapshot: Snapshot | None = None, source_url: str | None = None,
                period_start: date | None = None, period_end: date | None = None,
                quote: str | None = None, source_id: str | None = None, note: str | None = None) -> bool:
        cur = self.conn.execute(
            """insert into observations (metric_key, entity_id, period_start, period_end, as_of, value, unit,
                   confidence, source_id, source_url, snapshot_id, quote, extracted_by, note)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'parser',%s)
               on conflict do nothing""",
            (metric_key, entity_id, period_start, period_end, as_of, Decimal(str(value)), unit,
             confidence, source_id or self.source_id, source_url or (snapshot.url if snapshot else None),
             snapshot.id if snapshot else None, quote, note))
        self.rows_written += cur.rowcount
        return cur.rowcount > 0

    def event(self, type_: str, entity_id: str | None, occurred_at: date, title: str, *,
              summary: str | None = None, source_url: str | None = None) -> bool:
        cur = self.conn.execute(
            """insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
               values (%s,%s,%s,%s,%s,%s,%s) on conflict do nothing""",
            (type_, entity_id, occurred_at, title, summary, self.source_id, source_url))
        self.rows_written += cur.rowcount
        return cur.rowcount > 0

    @staticmethod
    def jsonb(v: Any) -> Jsonb:
        return Jsonb(v)

    def close(self) -> None:
        if self._client:
            self._client.close()


class Collector:
    name: ClassVar[str]
    source_id: ClassVar[str]
    description: ClassVar[str]
    interval: ClassVar[timedelta]

    def run(self, ctx: RunContext) -> str | None:
        """执行采集，返回一句话摘要。内容未变时可以 return 'unchanged'。"""
        raise NotImplementedError


_BOT_MARKERS = (b"Access Denied", b"errors.edgesuite.net", b"Undeclared Automated Tool",
                b"cf-chl-", b"captcha")


def _looks_like_bot_wall(body: bytes) -> bool:
    head = body[:4000]
    return len(body) < 20000 and any(m in head for m in _BOT_MARKERS)


def _ext(url: str) -> str:
    tail = url.split("?")[0].rsplit("/", 1)[-1]
    return "." + tail.rsplit(".", 1)[-1].lower() if "." in tail else ".bin"
