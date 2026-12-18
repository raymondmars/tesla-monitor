# syntax=docker/dockerfile:1
# 网站镜像：Next.js 生产构建（next build），运行 next start，端口 3100。
# 构建上下文是仓库根目录：docker build -f web/Dockerfile .
#
# 没有用 output: "standalone"：那需要改 next.config.ts，而 next start 支持全部特性。
# 运行阶段只装生产依赖，体积也可以接受。
# 密钥（DATABASE_URL、ADMIN_TOKEN 等）不进镜像，运行时由 compose 传入；.env 已被 .dockerignore 排除。

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- 全部依赖（构建用）----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---- 构建 ----
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY web/ ./
# public/ 目前没有文件，git 不跟踪空目录，这里补建以便下面复制
RUN mkdir -p public && npm run build && rm -rf .next/cache

# ---- 生产依赖 ----
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

# ---- 运行 ----
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3100 \
    HOSTNAME=0.0.0.0

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json /app/next.config.ts ./
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next ./.next

USER node
EXPOSE 3100

CMD ["node_modules/.bin/next", "start", "--port", "3100", "--hostname", "0.0.0.0"]
