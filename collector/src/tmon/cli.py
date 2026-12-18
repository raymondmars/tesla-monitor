"""命令行：tmon migrate | list | run <name...> | due | status"""

from __future__ import annotations

import traceback
from datetime import datetime, timezone

import typer

from .base import Blocked, RunContext, Skipped
from .collectors import REGISTRY
from .db import connect, migrate as run_migrations

app = typer.Typer(no_args_is_help=True, add_completion=False)


@app.command()
def migrate() -> None:
    """执行未应用的数据库迁移。"""
    with connect() as conn:
        done = run_migrations(conn)
    typer.echo("已应用：" + ", ".join(done) if done else "数据库已是最新")


@app.command("list")
def list_() -> None:
    """列出全部采集器。"""
    for name, cls in REGISTRY.items():
        typer.echo(f"{name:18} 每 {cls.interval}  {cls.description}")


def _run_one(name: str, force: bool) -> str:
    cls = REGISTRY[name]
    with connect() as conn:
        run_id = conn.execute("insert into collector_runs (collector) values (%s) returning id",
                              (name,)).fetchone()["id"]
        conn.commit()
        ctx = RunContext(conn=conn, collector=name, source_id=cls.source_id, force=force)
        status, message = "ok", None
        try:
            message = cls().run(ctx)
            if message == "unchanged":
                status, message = "unchanged", "内容未变化"
            conn.commit()
        except Blocked as e:
            conn.commit()  # 保留被拦截时的快照记录
            status, message = "blocked", str(e)
        except Skipped as e:
            conn.rollback()
            status, message = "skipped", str(e)
        except Exception as e:  # noqa: BLE001 — 记录任何失败，不影响其他采集器
            conn.rollback()
            status, message = "error", f"{type(e).__name__}: {e}\n{traceback.format_exc(limit=3)}"
        finally:
            ctx.close()
        conn.execute(
            "update collector_runs set finished_at=now(), status=%s, message=%s, snapshot_count=%s, "
            "rows_written=%s where id=%s",
            (status, message, len(ctx.snapshots), ctx.rows_written, run_id))
        conn.commit()
    return f"[{status}] {name}: {(message or '').splitlines()[0] if message else ''}"


@app.command()
def run(names: list[str] = typer.Argument(None, help="采集器名称；不填则全部运行"),
        force: bool = typer.Option(False, "--force", help="内容未变也重新解析")) -> None:
    """立即运行采集器。"""
    for name in names or list(REGISTRY):
        if name not in REGISTRY:
            raise typer.BadParameter(f"未知采集器 {name}，可选：{', '.join(REGISTRY)}")
        typer.echo(_run_one(name, force))


@app.command()
def due() -> None:
    """只运行已到期的采集器（给 cron 每 15 分钟调用一次）。"""
    now = datetime.now(timezone.utc)
    with connect() as conn:
        last = {r["collector"]: r["started_at"] for r in conn.execute(
            "select collector, max(started_at) as started_at from collector_runs "
            "where status in ('ok','unchanged','blocked','skipped') group by collector")}
    ran = False
    for name, cls in REGISTRY.items():
        if name not in last or now - last[name] >= cls.interval:
            typer.echo(_run_one(name, False))
            ran = True
    if not ran:
        typer.echo("没有到期的采集器")


@app.command()
def status() -> None:
    """各采集器最近一次运行情况。"""
    with connect() as conn:
        rows = conn.execute(
            "select distinct on (collector) collector, started_at, status, message, rows_written "
            "from collector_runs order by collector, started_at desc").fetchall()
    seen = {r["collector"]: r for r in rows}
    for name in REGISTRY:
        r = seen.get(name)
        if not r:
            typer.echo(f"{name:18} 从未运行")
            continue
        msg = (r["message"] or "").splitlines()[0] if r["message"] else ""
        typer.echo(f"{name:18} {r['started_at']:%Y-%m-%d %H:%M}  {r['status']:9} +{r['rows_written']}  {msg}")


if __name__ == "__main__":
    app()
