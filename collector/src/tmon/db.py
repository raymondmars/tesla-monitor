"""数据库连接与迁移。迁移就是按文件名顺序执行 migrations/*.sql，并记在 schema_migrations 里。"""

from __future__ import annotations

import psycopg
from psycopg.rows import dict_row

from .config import MIGRATIONS_DIR, get_settings


def connect() -> psycopg.Connection:
    return psycopg.connect(get_settings().database_url, row_factory=dict_row)


def migrate(conn: psycopg.Connection) -> list[str]:
    conn.execute(
        "create table if not exists schema_migrations ("
        " name text primary key, applied_at timestamptz not null default now())"
    )
    applied = {r["name"] for r in conn.execute("select name from schema_migrations")}
    done: list[str] = []
    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if path.name in applied:
            continue
        with conn.transaction():
            conn.execute(path.read_text())
            conn.execute("insert into schema_migrations (name) values (%s)", (path.name,))
        done.append(path.name)
    conn.commit()
    return done
