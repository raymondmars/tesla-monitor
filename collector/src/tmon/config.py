"""配置：从仓库根目录的 .env 读取。"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[3]
COLLECTOR_ROOT = REPO_ROOT / "collector"
MIGRATIONS_DIR = COLLECTOR_ROOT / "migrations"

load_dotenv(REPO_ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    database_url: str
    snapshot_dir: Path
    sec_user_agent: str
    http_user_agent: str


def get_settings() -> Settings:
    db = os.environ.get("DATABASE_URL")
    if not db:
        raise RuntimeError("缺少 DATABASE_URL，请在仓库根目录的 .env 里配置")
    snap = Path(os.environ.get("SNAPSHOT_DIR", "./data/snapshots"))
    if not snap.is_absolute():
        snap = REPO_ROOT / snap
    return Settings(
        database_url=db,
        snapshot_dir=snap,
        sec_user_agent=os.environ.get("SEC_USER_AGENT", "").strip(),
        http_user_agent=os.environ.get("HTTP_USER_AGENT", "tesla-monitor/0.1 (data collection)"),
    )
