# Tesla Monitor

监控特斯拉各条产品线的表现：交付、Robotaxi / Cybercab、FSD、事故报告。架构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

> **免责声明**：本项目所有数据均来自公开网络（SEC 文件、NHTSA、各国登记机构、特斯拉官网、第三方行情和媒体报道等），由程序自动采集或人工整理，可能存在延迟、遗漏或错误。本项目仅供个人学习研究使用，不构成任何投资建议，请谨慎将其作为投资决策的依据。本项目与 Tesla, Inc. 没有任何关联。

## 在线演示

**https://tesla.raymondjiang.com/**

![Tesla Monitor 总览页](docs/images/home.webp)

想看数据，直接打开上面的演示站点就行，不需要安装任何东西；想自己跑一份、改代码或加数据源，按下文[Docker 部署](#docker-部署)在自己的服务器上部署（已经有 Postgres 和 Nginx 的，见[接入已有的 Docker 环境](#接入已有的-docker-环境)）。

演示站点是作者个人服务器上的一份部署，代码就是本仓库：采集器每 15 分钟检查一次，各数据源按自己的频率更新。它不保证一直可用；后台需要口令，不对外开放。

## 目录结构

```
collector/   Python 采集端（uv 项目，命令行 tmon）
  migrations/  数据库迁移（按文件名顺序执行）
  src/tmon/    采集框架 + 各采集器
web/         Next.js 网站（总览 / Robotaxi / FSD / 数据说明 / 后台）
scripts/     发布镜像（release.sh）、cron 调用脚本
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

Tesla 官网拒绝自动访问（返回 403），所以 Robotaxi 城市、里程计数器、各国 FSD 价格由人工打开网页读取后写成迁移文件，见下文「人工录入的数据」。最早的一批来自 2026-12 的媒体报道（`migrations/003_seed_reported.sql`），每条都附了原文链接。

定时运行：把 `scripts/run-due.sh` 加进 crontab，每 15 分钟一次。

## 网站

```bash
cd web
npm install
npm run build && npm start -- --port 3100   # 生产模式
npm run dev -- --port 3100                  # 开发模式
```

后台在 `/admin`，用 `ADMIN_TOKEN` 登录。可以录入指标数值、价格（自动截止旧价）、城市运营状态、事件，也可以作废有问题的记录。后台录入只改当前这台机器的数据库，适合临时修正；要长期保留、在各处部署都生效的数据，请按「人工录入的数据」写成迁移文件。

## 部署到服务器（不用 Docker）

推荐用下面的 Docker 部署。不用 Docker 时：

1. 在服务器的 Postgres 里建库：`create database tesla_monitor;`（不需要 PostGIS）
2. 拷贝仓库，在根目录写 `.env`，把 `DATABASE_URL` 指向服务器的库
3. `cd collector && uv sync && uv run tmon migrate && uv run tmon run`
4. crontab 加上 `*/15 * * * * /path/to/tesla-monitor/scripts/run-due.sh`
5. `cd web && npm ci && npm run build`，再用 systemd 或 pm2 常驻运行 `npm start -- --port 3100`，前面接 Nginx 和 https

本地库的数据可以用 `pg_dump tesla_monitor | psql <服务器连接串>` 迁过去，也可以在服务器上重新跑迁移和采集（种子数据会一起写入）。

## Docker 部署

上面那套 cron + systemd 的替代方案：`web` 和 `collector` 各一个容器，定时由 collector 容器自己循环完成，宿主机不需要 cron、Python 或 Node。

镜像**在本地构建、推送到镜像仓库，服务器只拉取**，不在服务器上构建。服务器上只需要 `docker-compose.yml` 和 `.env` 两个文件，不需要拷贝整个仓库。两个镜像同一个版本号，每次一起发布：网站的查询依赖采集器迁移出来的表结构，不要只更新其中一个。

```
docker-compose.yml     web + collector（+ 可选的 postgres）
web/Dockerfile         next build（精简输出 standalone）→ node server.js，端口 3100，镜像约 100 MB
collector/Dockerfile   Python 3.12 + uv，入口 tmon
scripts/release.sh     本地构建两个镜像并推送到镜像仓库
.dockerignore          .env、data/、node_modules 等不进镜像
```

### 环境变量

本地和服务器各有一份 `.env`（都不进 git）。compose 会自动读取它，但只把下面这些变量传进容器，`.env` 文件本身不进镜像。

| 变量 | 用在 | 说明 |
|---|---|---|
| `DATABASE_URL` | web、collector | 必填。容器里的 `localhost` 是容器自己：库在宿主机上就写 `host.docker.internal`，例如 `postgresql://user:pass@host.docker.internal:5432/tesla_monitor` |
| `SNAPSHOT_DIR` | collector | Docker 里不用设：compose 固定为容器内 `/data/snapshots`，挂在命名卷 `snapshots` 上（实际卷名 `tesla-monitor_snapshots`）。`.env` 里的值只对非 Docker 运行生效 |
| `SEC_USER_AGENT` | collector | SEC 要求的联系方式；留空则跳过交付数据采集 |
| `ADMIN_TOKEN` | web | 后台登录口令；不设则无法登录后台 |
| `GA_MEASUREMENT_ID` | web | 可选。Google Analytics 4 的衡量 ID（`G-` 开头）。网站在运行时读取，不进代码也不进镜像，改了只需重启 web 容器；不设就不加载任何统计脚本 |
| `INSECURE_COOKIE` | web | 只走 http（没有 https）时设为 `1`，否则浏览器会丢弃登录 cookie |
| `WEB_BIND` / `WEB_PORT` | web | 可选。默认 `127.0.0.1:3100`，只给本机的 Nginx 转发；直接对外开放就设 `WEB_BIND=0.0.0.0` |
| `COLLECT_INTERVAL` | collector | 可选。两次 `tmon due` 之间的秒数，默认 `900`（15 分钟） |
| `POSTGRES_PASSWORD` | postgres | 只在使用可选的 `postgres` 服务时需要 |
| `IMAGE_PREFIX` | 本地、服务器 | 镜像仓库地址加名称前缀，例如 `registry.example.com/me/tesla-monitor`，实际镜像为 `…-web`、`…-collector`。两边要一致 |
| `IMAGE_TAG` | 服务器 | 可选。要运行的版本，默认 `latest`；固定成某个版本号便于回滚 |
| `PLATFORMS` | 本地 | 可选。服务器的 CPU 架构，默认 `linux/amd64`；ARM 服务器写 `linux/arm64`。Apple 芯片的 Mac 构建 amd64 镜像要靠模拟，会慢一些 |

宿主机上的 Postgres 要能被容器访问：`listen_addresses` 包含 Docker 网桥地址（或 `*`），`pg_hba.conf` 允许 Docker 网段（通常是 `172.16.0.0/12`）。如果服务器上的 Postgres 本身也是容器，也可以把它接到本项目的网络里，再用容器名连接。

### 发布新版本（本地）

1. 在 `.env` 里设置 `IMAGE_PREFIX`（以及服务器不是 x86 时的 `PLATFORMS`），并登录镜像仓库：`docker login <仓库地址>`
2. 提交改动后构建并推送：

   ```bash
   scripts/release.sh
   ```

   版本号默认是当前提交的短哈希，同时更新 `latest`。工作区有未提交的改动时脚本会先提醒。

### 首次部署（服务器）

1. 在服务器的 Postgres 里建库：`create database tesla_monitor;`
2. 新建一个目录，放入本仓库的 `docker-compose.yml`，再写一份 `.env`（见上表，至少要有 `DATABASE_URL` 和 `IMAGE_PREFIX`）
3. 登录镜像仓库，拉取并启动：

   ```bash
   docker compose pull && docker compose up -d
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
docker compose --profile localdb pull && docker compose --profile localdb up -d
```

### 更新（服务器）

本地执行 `scripts/release.sh` 之后，在服务器上：

```bash
docker compose pull && docker compose up -d
```

collector 重启时会自动执行新的迁移。`docker-compose.yml` 本身有改动时，记得把新文件也拷到服务器。快照卷和数据库都不受更新影响；不要用 `docker compose down -v`，它会删掉快照卷（以及可选 postgres 的数据卷）。

回滚：把服务器 `.env` 里的 `IMAGE_TAG` 改成之前的版本号，再执行上面的命令。注意数据库迁移不会回退，回滚只适合迁移没有改表结构的版本。

### 接入已有的 Docker 环境

服务器上已经有 Postgres 容器、Nginx 容器和一个 compose 文件时，不必单独起一套，可以把 web 和 collector 加进现有的 compose。下面是一种可行的做法，尖括号里的名字换成你自己的。

**1. 在已有的 Postgres 里建独立的库和角色**，和其他应用的数据互不影响：

```bash
docker exec -it <postgres 容器> psql -U <管理员账号> -d postgres
```

```sql
create role tesla_monitor login password '<随机密码>';
create database tesla_monitor owner tesla_monitor;
revoke all on database tesla_monitor from public;
```

不需要任何扩展，Postgres 16 及以上都可以。

**2. 写一个只有 root 能读的配置文件**（例如 `tesla-monitor.env`，`chmod 600`）。容器之间用容器名访问，所以主机名写 Postgres 的容器名：

```
DATABASE_URL=postgresql://tesla_monitor:<随机密码>@<postgres 容器>:5432/tesla_monitor
ADMIN_TOKEN=<随机口令>
SEC_USER_AGENT=<名字> <邮箱>
# 可选：Google Analytics 4 衡量 ID
GA_MEASUREMENT_ID=G-XXXXXXXXXX
```

**3. 在现有 compose 里加两个服务**。web 同时接入 Nginx 所在网络和 Postgres 所在网络，collector 只需要接入 Postgres 所在网络；两个网络都在 compose 顶层声明为 `external: true`：

```yaml
  tesla-monitor-web:
    image: <IMAGE_PREFIX>-web:latest
    container_name: tesla-monitor-web
    restart: always
    env_file:
      - ./tesla-monitor.env
    ports:
      - "127.0.0.1:3100:3100"
    networks:
      - <nginx 所在网络>
      - <postgres 所在网络>

  tesla-monitor-collector:
    image: <IMAGE_PREFIX>-collector:latest
    container_name: tesla-monitor-collector
    restart: always
    init: true
    env_file:
      - ./tesla-monitor.env
    environment:
      SNAPSHOT_DIR: /data/snapshots
      COLLECT_INTERVAL: "900"
    volumes:
      - /srv/tesla-monitor/snapshots:/data/snapshots   # 先 mkdir，并 chown 10001:10001（容器内用户）
    networks:
      - <postgres 所在网络>
    entrypoint: ["/bin/sh", "-c"]
    command:
      - |
        set -e
        tmon migrate
        while true; do
          echo "=== $$(date -u '+%F %T') UTC  tmon due"
          tmon due || echo "tmon due 失败（退出码 $$?），$${COLLECT_INTERVAL} 秒后再试"
          sleep "$${COLLECT_INTERVAL}"
        done
```

只启动或更新这两个服务，不影响同一个 compose 里的其他服务：

```bash
docker compose pull tesla-monitor-web tesla-monitor-collector && docker compose up -d --no-deps tesla-monitor-web tesla-monitor-collector
```

**4. Nginx 反向代理**。Nginx 也在容器里时，用容器名转发，并且要让 Nginx 每次请求时重新解析容器名：

```nginx
server {
    listen 80;
    server_name tesla.example.com;

    # Docker 内置 DNS；结果缓存 10 秒。web 容器重建后 IP 会变，这样不用重载 Nginx 也能自动跟上
    resolver 127.0.0.11 valid=10s ipv6=off;
    resolver_timeout 5s;
    set $tesla_upstream http://tesla-monitor-web:3100;   # 不要带结尾的 /，否则路径会被替换

    gzip on;
    gzip_min_length 1024;
    gzip_types application/json application/javascript text/css text/plain image/svg+xml;

    location / {
        proxy_pass $tesla_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    # 带哈希的静态文件，可以长期缓存
    location /_next/static/ {
        proxy_pass $tesla_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        expires 365d;
        add_header Cache-Control "public, immutable";
    }
}
```

如果 `proxy_pass` 直接写 `http://tesla-monitor-web:3100`，Nginx 只在启动时解析一次；之后每次发布重建 web 容器、IP 一变，就会一直 504，直到重载 Nginx。`127.0.0.11` 只在 Nginx 容器接入了自定义网络时才有。

**5. https**。后台登录的 cookie 只在 https 下生效。前面有 Cloudflare 时，在 Cloudflare 打开 https，并用「Always Use HTTPS」或一条重定向规则把 http 跳到 https；这时 Nginx 只监听 80 即可，`X-Forwarded-Proto` 可以改用 `$http_x_forwarded_proto`。

**内存**：web 平时约 60–130 MB，并发较高时可到 400 MB 左右；collector 空闲时只有几 MB，运行采集器时一般几十 MB，首次回填（尤其是德国登记）时会更高。小内存服务器建议留出 500 MB 以上的余量。

### 日志

两个容器都直接输出到 stdout，用 `docker compose logs` 查看；单个容器的日志文件最多保留 5 × 10 MB。不再使用 `scripts/run-due.sh` 和 `data/logs/`。

## 人工录入的数据

采集器拿不到的数据（主要是特斯拉官网：Robotaxi 城市和里程、FSD 价格和开放国家等）由人打开网页读取，**写成迁移文件提交到仓库**，不直接改某一个数据库。这样每个数值的来源、时间都在 git 历史里，本地、服务器和任何人部署的副本都会得到同样的数据。

### 流程

1. 打开网页读取数值，记下网址和读取日期。
2. 在 `collector/migrations/` 新建下一个编号的文件，例如 `013_tesla_web_20270115.sql`，写入数据（写法见下）。
3. 本地执行并检查网站：
   ```bash
   cd collector && uv run tmon migrate
   ```
4. 提交并推送：
   ```bash
   git add collector/migrations && git commit -m "录入 2027-01-15 官网数据" && git push
   ```
5. 发布并更新服务器（迁移文件打包在采集器镜像里，所以要发新镜像）：本地执行 `scripts/release.sh`，服务器上执行 `docker compose pull && docker compose up -d`。
   采集器启动时自动执行新迁移，网站随即显示新数据。不急的数据可以攒几次再发布。

### 写法约定

- **指标数值**写进 `observations`：`extracted_by` 填 `'manual'`，`source_id` 填数据来源（官网是 `tesla_web`），`source_url` 填具体网页，`as_of` 填读取日期；可以在 `note` 里说明口径。
- **城市运营状态**写进 `service_areas`，**价格**写进 `price_points`。先把同一城市/服务或同一国家/产品当前有效那一行的 `valid_to` 设为新记录生效日的前一天，再插入新行。
- **不要手写「新城市」「调价」事件**：城市状态变成 `live`、价格变化时，数据库会自动生成事件（迁移 012），手写会重复。其他事件（里程碑、监管等）照常写进 `events`。
- 插入语句尽量写成可重复执行（`on conflict do nothing` 或 `where not exists`），已执行过的迁移文件不要再改，修正请写新的迁移。
- 只录入公开网页上的信息，不要放账号、口令、内部地址等不能公开的内容（本仓库是开源的）。

参考：`005_tesla_web_20261218.sql`（官网里程、价格、城市状态）、`008_fsd_prices_configurator.sql`（配置器价格及修正旧记录）。

## 免责声明

本项目所有数据均来自公开网络，由程序自动采集或人工整理，可能存在延迟、遗漏或错误。本项目仅供个人学习研究使用，不构成任何投资建议，请谨慎将其作为投资决策的依据；据此作出的任何决定，风险由使用者自行承担。本项目与 Tesla, Inc. 没有任何关联，「Tesla」及相关名称是其所有者的商标。

## 许可证

[MIT](LICENSE)。本项目为非官方项目，与 Tesla, Inc. 无关联；采集的数据版权归各数据来源所有，使用时请遵守各来源的条款。
