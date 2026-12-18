# syntax=docker/dockerfile:1
# 网站镜像：Next.js 精简输出（output: "standalone"），运行 node server.js，端口 3100。
# 构建上下文是仓库根目录：docker build -f web/Dockerfile .
#
# standalone 只带上服务端实际用到的文件和依赖，运行阶段不需要 npm install，也不需要完整 node_modules。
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

# ---- 运行 ----
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3100 \
    HOSTNAME=0.0.0.0

# server.js 和精简后的 node_modules；静态资源和 public 需要另外复制
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

USER node
EXPOSE 3100

CMD ["node", "server.js"]
