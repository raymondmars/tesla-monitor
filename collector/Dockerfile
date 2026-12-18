# syntax=docker/dockerfile:1
# 采集端镜像：Python 3.12 + uv，入口是 tmon。
# 构建上下文是仓库根目录：docker build -f collector/Dockerfile .
#
# 目录布局保持和仓库一致（/app/collector/src/tmon），因为 tmon 按源码位置
# 找 collector/migrations；项目以可编辑方式装进 .venv，正好满足这一点。

FROM python:3.12-slim-bookworm

COPY --from=ghcr.io/astral-sh/uv:0.12.23 /uv /uvx /bin/

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app/collector

# 先只装依赖，源码改动时可以复用这一层
COPY collector/pyproject.toml collector/uv.lock collector/.python-version ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

COPY collector/src ./src
COPY collector/migrations ./migrations
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev

# 非 root 运行；快照目录挂持久卷（见 docker-compose.yml）
RUN useradd --system --uid 10001 --home-dir /app tmon \
    && mkdir -p /data/snapshots \
    && chown -R tmon /data

ENV PATH="/app/collector/.venv/bin:$PATH" \
    SNAPSHOT_DIR=/data/snapshots

USER tmon
VOLUME ["/data/snapshots"]

ENTRYPOINT ["tmon"]
CMD ["--help"]
