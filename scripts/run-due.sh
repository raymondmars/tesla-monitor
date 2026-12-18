#!/usr/bin/env bash
# 给 cron 调用：只运行已到期的采集器，日志写到 data/logs/collector.log。
# 本机 crontab 示例（每 15 分钟）：
#   */15 * * * * /绝对路径/tesla-monitor/scripts/run-due.sh
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/data/logs"
cd "$ROOT/collector"
{
  echo "=== $(date '+%F %T')"
  uv run --quiet tmon due
} >> "$ROOT/data/logs/collector.log" 2>&1
