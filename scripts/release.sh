#!/usr/bin/env bash
# 本地构建两个镜像并推送到镜像仓库，服务器之后只需要 docker compose pull && docker compose up -d。
#
# 用法：scripts/release.sh [版本号]
#   版本号默认取当前提交的短哈希；同时会打上 latest。
# 需要的配置（仓库根目录 .env）：
#   IMAGE_PREFIX  镜像名前缀，例如 registry.example.com/me/tesla-monitor
#                 → registry.example.com/me/tesla-monitor-web、…-collector
#   PLATFORMS     目标服务器的 CPU 架构，默认 linux/amd64（服务器是 ARM 就写 linux/arm64）
# 推送前请先 docker login 到你的镜像仓库。
set -euo pipefail
cd "$(dirname "$0")/.."

env_value() { # 从 .env 读一个变量（不 source 整个文件）
  [ -f .env ] && sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/^"//' -e 's/"$//' || true
}

IMAGE_PREFIX="${IMAGE_PREFIX:-$(env_value IMAGE_PREFIX)}"
PLATFORMS="${PLATFORMS:-$(env_value PLATFORMS)}"
PLATFORMS="${PLATFORMS:-linux/amd64}"
if [ -z "${IMAGE_PREFIX}" ]; then
  echo "请在 .env 里设置 IMAGE_PREFIX（镜像仓库地址 + 名称前缀）" >&2
  exit 1
fi

TAG="${1:-$(git rev-parse --short HEAD)}"
if [ -n "$(git status --porcelain)" ]; then
  echo "注意：工作区有未提交的改动，镜像会包含这些改动，但版本号 ${TAG} 对应的提交里没有。" >&2
  read -r -p "继续？[y/N] " ok
  [ "${ok}" = "y" ] || exit 1
fi

for svc in web collector; do
  image="${IMAGE_PREFIX}-${svc}"
  echo "=== 构建并推送 ${image}:${TAG}（${PLATFORMS}）"
  docker buildx build \
    --platform "${PLATFORMS}" \
    -f "${svc}/Dockerfile" \
    -t "${image}:${TAG}" -t "${image}:latest" \
    --push .
done

cat <<MSG

已推送版本 ${TAG}。服务器上（与 docker-compose.yml、.env 同一目录）：
  docker compose pull && docker compose up -d
如果服务器的 .env 固定了 IMAGE_TAG，先把它改成 ${TAG}。
MSG
