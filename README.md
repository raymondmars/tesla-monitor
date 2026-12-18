# Tesla Monitor

监控特斯拉各条产品线的表现：交付、Robotaxi / Cybercab、FSD、事故报告。架构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

```
collector/   Python 采集端（uv 项目，命令行 tmon）
  migrations/  数据库迁移（按文件名顺序执行）
  src/tmon/    采集框架 + 各采集器
web/         Next.js 网站（总览 / Robotaxi / FSD / 数据说明 / 后台）
scripts/     cron 调用脚本
data/        原始快照与日志（不进 git）
.env         两端共用的配置（不进 git）
```

## 配置（仓库根目录 `.env`）

从模板复制一份再填写：`cp .env.example .env`。

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | Postgres 连接串。本地指向 Docker 里的 `postgres` 容器、库名 `tesla_monitor` |
| `SNAPSHOT_DIR` | 原始快照目录，默认 `./data/snapshots` |
| `SEC_USER_AGENT` | SEC 要求写明联系方式，例如 `tesla-monitor you@example.com`。留空则跳过交付数据采集 |
| `ADMIN_TOKEN` | 后台登录口令 |
| `INSECURE_COOKIE` | 服务器只走 http（没有 https）时设为 `1`，否则登录 cookie 会被浏览器丢弃 |

`web/.env.local` 是指向 `../.env` 的软链接。

## 采集端

```bash
cd collector
uv run tmon migrate          # 建表 / 升级
uv run tmon list             # 列出采集器
uv run tmon run              # 全部跑一遍（也可以指定名字：tmon run nhtsa_sgo_ads）
uv run tmon run --force X    # 内容没变也重新解析
uv run tmon due              # 只跑到期的（给 cron 用）
uv run tmon status           # 最近运行情况
uv run pytest -q             # 解析器测试
```

| 采集器 | 数据 | 频率 |
|---|---|---|
| `sec_deliveries` | 季度产量 / 交付 / 储能部署（SEC 8-K 附件 99），首次运行回填历史 | 6 小时 |
| `yahoo_price` | TSLA 每日收盘价（Yahoo Finance 非官方公开接口），配合财报封面总股数估算市值；2025 年起 | 6 小时 |
| `sec_update` | 季度更新信（财报 8-K 附件 99.1）：调整后 EBITDA、薪酬方案口径的累计交付和 FSD 活跃订阅 | 6 小时 |
| `sec_financials` | 季度财务（SEC 10-Q/10-K XBRL）：分业务收入与成本、利润、现金流、地区收入；2019 年起，分业务明细 2022 Q3 起 | 6 小时 |
| `nhtsa_sgo_ads` | NHTSA 无人驾驶事故报告（Robotaxi / Cybercab，可拆出 Cybercab） | 每天 |
| `nhtsa_sgo_adas` | NHTSA L2 辅助驾驶事故报告（Autopilot / FSD），合并 2021-07 起的归档文件；2025-06-16 规则修订前后不可直接比较 | 每天 |
| `nhtsa_recalls` | NHTSA 召回（美国交通部开放数据）：次数、涉及车辆、是否 OTA 修复 | 12 小时 |
| `nhtsa_investigations` | NHTSA 缺陷调查（ODI）：立案、结案、是否导致召回 | 12 小时 |
| `reg_nl` | 荷兰新车登记（RDW 开放数据），按月、按车型，2023 年起 | 每天 |
| `reg_de` | 德国新车登记（KBA FZ10 月报），2022 年起；首次回填约 10 分钟 | 每天 |
| `reg_uk` | 英国新车登记（SMMT），只有最新一个月，历史逐月累积 | 每天 |
| `reg_no` | 挪威新车登记（OFV），上月车型明细 + 本月至今 | 每天 |
| `fx_rates` | 欧洲央行汇率，用于把各国价格折成美元 | 12 小时 |

Tesla 官网拒绝自动访问（返回 403），所以 Robotaxi 城市、里程计数器、各国 FSD 价格目前在后台手工录入。初始数据来自 2026-12 的媒体报道（`migrations/003_seed_reported.sql`），每条都附了原文链接。

定时运行：把 `scripts/run-due.sh` 加进 crontab，每 15 分钟一次。

## 网站

```bash
cd web
npm install
npm run build && npm start -- --port 3100   # 生产模式
npm run dev -- --port 3100                  # 开发模式
```

后台在 `/admin`，用 `ADMIN_TOKEN` 登录。可以录入指标数值、价格（自动截止旧价并生成调价事件）、城市运营状态、事件，也可以作废有问题的记录。

## 部署到服务器

1. 在服务器的 Postgres 里建库：`create database tesla_monitor;`（不需要 PostGIS）
2. 拷贝仓库，在根目录写 `.env`，把 `DATABASE_URL` 指向服务器的库
3. `cd collector && uv sync && uv run tmon migrate && uv run tmon run`
4. crontab 加上 `*/15 * * * * /path/to/tesla-monitor/scripts/run-due.sh`
5. `cd web && npm ci && npm run build`，再用 systemd 或 pm2 常驻运行 `npm start -- --port 3100`，前面接 Nginx 和 https

本地库的数据可以用 `pg_dump tesla_monitor | psql <服务器连接串>` 迁过去，也可以在服务器上重新跑迁移和采集（种子数据会一起写入）。

## Docker 部署

上面那套 cron + systemd 的替代方案：`web` 和 `collector` 各一个容器，定时由 collector 容器自己循环完成，宿主机不需要 cron、Python 或 Node。

```
docker-compose.yml     web + collector（+ 可选的 postgres）
web/Dockerfile         next build → next start，端口 3100
collector/Dockerfile   Python 3.12 + uv，入口 tmon
.dockerignore          .env、data/、node_modules 等不进镜像
```

### 环境变量

都写在仓库根目录 `.env`。compose 会自动读取它，但只把下面这些变量传进容器，`.env` 文件本身不进镜像。

| 变量 | 用在 | 说明 |
|---|---|---|
| `DATABASE_URL` | web、collector | 必填。容器里的 `localhost` 是容器自己：库在宿主机上就写 `host.docker.internal`，例如 `postgresql://user:pass@host.docker.internal:5432/tesla_monitor` |
| `SNAPSHOT_DIR` | collector | Docker 里不用设：compose 固定为容器内 `/data/snapshots`，挂在命名卷 `snapshots` 上（实际卷名 `tesla-monitor_snapshots`）。`.env` 里的值只对非 Docker 运行生效 |
| `SEC_USER_AGENT` | collector | SEC 要求的联系方式；留空则跳过交付数据采集 |
| `ADMIN_TOKEN` | web | 后台登录口令；不设则无法登录后台 |
| `INSECURE_COOKIE` | web | 只走 http（没有 https）时设为 `1`，否则浏览器会丢弃登录 cookie |
| `WEB_BIND` / `WEB_PORT` | web | 可选。默认 `127.0.0.1:3100`，只给本机的 Nginx 转发；直接对外开放就设 `WEB_BIND=0.0.0.0` |
| `COLLECT_INTERVAL` | collector | 可选。两次 `tmon due` 之间的秒数，默认 `900`（15 分钟） |
| `POSTGRES_PASSWORD` | postgres | 只在使用可选的 `postgres` 服务时需要 |

宿主机上的 Postgres 要能被容器访问：`listen_addresses` 包含 Docker 网桥地址（或 `*`），`pg_hba.conf` 允许 Docker 网段（通常是 `172.16.0.0/12`）。如果服务器上的 Postgres 本身也是容器，也可以把它接到本项目的网络里，再用容器名连接。

### 首次部署

1. 在服务器的 Postgres 里建库：`create database tesla_monitor;`
2. 拷贝仓库到服务器，在根目录写 `.env`（见上表）
3. 构建并启动：

   ```bash
   docker compose up -d --build
   ```

4. 看日志确认采集在跑：

   ```bash
   docker compose logs -f collector
   ```

collector 启动时先执行 `tmon migrate`（建表、写入种子数据），然后每 15 分钟执行一次 `tmon due`。**首次运行时所有采集器都算到期，其中 `reg_de` 要回填 2022 年以来的德国月报，约需 10 分钟**，这段时间日志会停在它上面，属正常现象；网站可以照常打开，德国数据回填完才会出现。

查看采集情况：

```bash
docker compose exec collector tmon status
```

手动跑某个采集器：

```bash
docker compose exec collector tmon run --force nhtsa_recalls
```

没有现成的 Postgres 时，可以用 compose 里自带的：在 `.env` 设 `POSTGRES_PASSWORD`，把 `DATABASE_URL` 写成 `postgresql://tmon:<POSTGRES_PASSWORD>@postgres:5432/tesla_monitor`，然后：

```bash
docker compose --profile localdb up -d --build
```

### 更新

```bash
git pull
```

```bash
docker compose up -d --build
```

collector 重启时会自动执行新的迁移。快照卷和数据库都不受重建影响；不要用 `docker compose down -v`，它会删掉快照卷（以及可选 postgres 的数据卷）。

### 日志

两个容器都直接输出到 stdout，用 `docker compose logs` 查看；单个容器的日志文件最多保留 5 × 10 MB。不再使用 `scripts/run-due.sh` 和 `data/logs/`。

## 许可证

[MIT](LICENSE)。本项目为非官方项目，与 Tesla, Inc. 无关联；采集的数据版权归各数据来源所有，使用时请遵守各来源的条款。
