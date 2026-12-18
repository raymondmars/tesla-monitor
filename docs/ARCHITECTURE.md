# 特斯拉产品表现监控平台：整体架构方案（草案 v0.1）

> 状态：待评估 · 日期：2026-12-18
> 目标：定期拉取多源数据，持续监控特斯拉各条产品线的表现，包括汽车销量、Robotaxi、Cybercab、FSD、能源等，并通过网站展示趋势、地图和变化告警。

---

## 0. 一句话架构

**多源采集适配器 → 原始快照留档 → 解析 / LLM 抽取 → 校验与审核 → 带"来源 + 可信度"的统一指标库 → 变化检测与告警 → 看板网站**

这个项目的难点在**数据源**，技术本身不难。你关心的大部分指标，特斯拉都没有提供 API。有的只在财报里出现，有的来自第三方测绘或媒体报道。整个架构因此围绕三个原则来设计：

1. **每个数字都能追溯到原文**：存原始快照，每条观测值都记录来源和抓取时间。
2. **只追加，不覆盖**：价格、服务区、里程都按版本保存，可以回放历史。
3. **把可信度做成数据的一部分**：官方、官方估算、第三方测量、媒体报道四类分开标注，页面上也分开显示。

---

## 1. 指标与数据源可得性（设计的出发点）

| 领域 | 指标 | 最佳来源 | 性质 | 更新频率 | 获取方式 | 难度 |
|---|---|---|---|---|---|---|
| **汽车销量** | 全球季度产量 / 交付（分车型大类） | Tesla IR 季度 P&D 报告 | 官方 | 季度 | 抓 IR 新闻稿 | 低 |
| | 中国月度批发 / 出口 | 乘联会 CPCA | 官方行业数据 | 月 | 网页 / 新闻稿解析 | 中 |
| | 中国周度上险量 | 行业周报（媒体 / 社区转载） | 非官方 | 周 | 新闻抽取 | 中 |
| | 欧洲分国家注册量 | 各国注册机构：挪威 OFV（日更）、德国 KBA、英国 SMMT、法国 PFA/AAA、荷兰 RDW（开放数据）、瑞典 Mobility Sweden、西班牙 ANFAC 等 | 官方 | 日 / 月 | 每个国家一个适配器（Excel、PDF、HTML 都有） | 中到高 |
| | 美国月度销量 | 没有官方分月数据，只有 Cox / Motor Intelligence 的估算 | 估算 | 月 | 新闻抽取 | 中 |
| | 其他市场（澳、韩、加等） | 澳 EV Council/FCAI、韩 KAIDA 等 | 官方行业数据 | 月 | 适配器 | 中 |
| **Robotaxi** | 运营城市与状态（已运营 / 即将上线） | Tesla 官网 Robotaxi 页和安全报告页 | 官方 | 每日 | 页面抓取 + diff | 低 |
| | 服务区边界与面积 | Tesla **不公开** GeoJSON。第三方有 robotaxitracker.com、Geofence Tracker（实测可接单区域只占宣称区域的 59–78%） | 第三方测量 | 有变化时 | 使用前需取得第三方授权，或者自己手工描边 | 中到高 |
| | 累计自动驾驶里程 | Tesla 安全报告页的 live counter（**官方估算值**，按当前速度推算）+ 安全报告中的**实测里程** | 官方估算 / 官方实测 | 每小时到每日 | 页面抓取，两个数分开存 | 低 |
| | 车队规模 | 第三方追踪 | 第三方估算 | 每日 / 每周 | 视授权而定 | 中 |
| | 安全事故 | NHTSA SGO（Standing General Order）碰撞报告公开 CSV | 官方 | 月 | CSV 下载 | 低 |
| **Cybercab** | 投入运营的城市 | Tesla 官网（截至 12 月中旬：Austin、Dallas、Miami） | 官方 | 每日 | 页面抓取 | 低 |
| | 运营里程 | **目前没有单独披露**，Tesla 不按车型拆分里程 | 缺口 | — | 页面显示"未披露"，不做推测填充 | — |
| | 产量 / 交付里程碑 | 财报、电话会、官方帖子 | 官方 | 季度 / 不定期 | LLM 抽取 + 人工审核 | 中 |
| **FSD** | 活跃订阅量（Q3'26 为 174 万，含早期买断用户） | 财报、股东信、Musk 公开表态 | 官方 / 半官方 | 季度 / 不定期 | LLM 抽取 + 人工审核 | 中 |
| | 各国订阅 / 买断价格 | tesla.com 各国站点的 FSD 和配置器页面 | 官方 | 每日 | Playwright 低频抓取，网站有反爬 | 中到高 |
| | 可用国家 / 监管审批（欧盟、中国等） | 官网 + 新闻 | 官方 / 媒体 | 事件驱动 | 新闻抽取 → 事件表 | 中 |

**数据缺口要明说**：Cybercab 的单独里程、FSD 分地区订阅量目前都没有公开数据。系统里把这类指标标记为"未披露"，不编造数字。如果以后要做推算，就单独建一个"模型推算"类别，和真实数据分开展示。

---

## 2. 建议补充的监控维度

为了完整反映"整个特斯拉的产品表现"，建议加上下面这些，优先级从高到低：

| 类别 | 指标 | 价值 | 来源 |
|---|---|---|---|
| 汽车领先指标 | **各国新车价格 / 优惠 / 金融利率** | 降价和促销是需求信号，比销量早 1–2 个月出现 | tesla.com 各国配置器 |
| | **交付等待时间、库存车数量** | 等待时间拉长说明需求强，库存堆积说明需求弱 | tesla.com 配置器和库存页 |
| 自动驾驶 | FSD 版本发布节奏、各版本推送覆盖率 | 技术迭代速度 | 社区软件追踪站 |
| | 监管审批进度（欧盟 / 中国 / 日本 / 各美国州的 Robotaxi 许可） | 决定可服务市场的上限 | 新闻 + 加州 DMV/CPUC 等公开记录 |
| 能源 | 储能部署量（GWh）、太阳能部署 | 增长最快的业务线之一 | 季度 P&D 报告 |
| 基础设施 | 超充站和桩数量（全球、分国家） | 网络效应、对其他品牌开放带来的收入 | supercharge.info 开放数据 |
| 质量 | 召回（NHTSA recalls API）、投诉 | 质量风险 | NHTSA 开放 API |
| 其他产品 | Semi、Optimus、Cybertruck | 新业务里程碑 | 财报 + 新闻（事件流） |
| 资本市场 | 股价、市值、分析师评级 | 市场如何定价上述表现 | 行情 API |
| 事件流 | 新闻 / 官方 X 账号的结构化事件 | 把数字变化和事件对应起来 | 新闻源 + LLM 分类抽取 |

---

## 3. 系统架构

```
┌───────────────────────────────────────────────────────────────────────────┐
│ ① 调度层  Scheduler（cron：每小时 / 每日 / 每周 / 每月 / 季度事件触发）       │
└───────────────┬───────────────────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ② 采集层  Source Adapters（一个数据源一个适配器，统一接口 fetch() → Snapshot）│
│   官方页面(tesla.com 各国站/IR/安全报告) · 注册机构(KBA/SMMT/OFV/RDW…)       │
│   开放数据(NHTSA SGO/Recalls, supercharge.info) · 新闻/RSS/X · 手工录入        │
└───────────────┬───────────────────────────────────────────────────────────┘
                ▼
┌──────────────────────────────┐
│ ③ 原始快照存储 (S3/R2)        │  HTML / JSON / PDF / XLSX + 内容哈希
│   内容未变 → 跳过后续处理      │  → 可重放、可审计、可对比
└───────────────┬──────────────┘
                ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ④ 解析 / 抽取层                                                            │
│   确定性解析器（表格、页面结构） │ LLM 抽取器（财报、新闻、推文 → JSON + 原文引用）│
└───────────────┬───────────────────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ⑤ 校验与审核：单位 / 范围 / 环比突变 / 多源交叉校验                         │
│   通过 → 自动入库；可疑或 LLM 抽取 → 人工审核队列                           │
└───────────────┬───────────────────────────────────────────────────────────┘
                ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ⑥ 指标库  PostgreSQL + PostGIS                                              │
│   observations（时序观测）· geofences（服务区版本）· price_points（价格版本）│
│   events（事件）· sources · snapshots · fx_rates                            │
└───────┬──────────────────────────────┬────────────────────────────────────┘
        ▼                              ▼
┌──────────────────────┐   ┌──────────────────────────────────────────────┐
│ ⑦ 变化检测与告警      │   │ ⑧ API + 网站（Next.js）                       │
│ 新城市 / 服务区扩张 /  │   │ 总览 · 销量 · Robotaxi 地图 · Cybercab · FSD   │
│ 价格变动 / 里程里程碑 / │   │ 价格表 · 能源 · 事件时间线 · 方法说明          │
│ 采集失败 → 邮件/TG/飞书 │   │ /admin：审核队列 · 手工录入 · 采集健康度        │
└──────────────────────┘   └──────────────────────────────────────────────┘
```

### 各层要点

- **② 采集层**：所有适配器实现同一个接口 `fetch() -> Snapshot`，并声明各自的频率、来源等级和失败重试策略。新增一个数据源就是新增一个适配器，不影响其他部分。
- **③ 原始快照**：用内容哈希去重。页面没有变化就不触发解析，这样既省资源，也天然支持"有变化才告警"。解析逻辑改了，可以对历史快照重新跑一遍。
- **④ LLM 抽取**：财报、股东信、新闻、推文这类非结构化文本交给 Claude 抽取。每个抽取结果必须带**原文引用片段**和置信度。建议用 Sonnet 5.5 做抽取，Haiku 5.5 做新闻相关性的初筛。
- **⑤ 审核**：LLM 抽出来的数字默认进入审核队列，人工点一下"确认"才会正式发布。确定性解析器的结果通过规则校验后自动入库。
- **⑦ 告警**：基于版本 diff 触发，例如"Austin 服务区面积 +56%"、"德国 FSD 订阅价从 €99 调到 €129"、"新城市进入 coming soon"。另外加一类**采集健康告警**，在某个源连续失败或页面结构变化时通知你。

---

## 4. 数据模型（核心表）

```sql
sources       (id, name, url, kind[official|third_party|media|estimate], priority, terms_note)
metrics       (id, key, name, unit, granularity, description)
              -- key 例：deliveries.total, registrations.country, robotaxi.miles.cumulative_est,
              --       robotaxi.miles.measured, fsd.subscribers.active, robotaxi.fleet_size
entities      (id, kind[global|region|country|city], code, name, parent_id)
snapshots     (id, source_id, url, fetched_at, http_status, content_hash, storage_key)

observations  (id, metric_id, entity_id,
               period_start, period_end, as_of,          -- 区间型(月销量)与时点型(累计里程)都支持
               value, unit, currency,
               confidence[official|official_estimate|third_party|reported|modeled],
               source_id, snapshot_id, quote,             -- quote = 原文引用片段
               extracted_by[parser|llm|manual], review_status[auto|pending|approved|rejected],
               created_at)
-- 视图 canonical_observations：同一 metric+entity+period 下按 source.priority 选出展示值

geofences     (id, city_entity_id, service[robotaxi|cybercab], geom GEOMETRY(MultiPolygon,4326),
               area_km2, valid_from, valid_to, source_id, snapshot_id)

price_points  (id, country_entity_id, product[fsd_subscription|fsd_purchase|model_y_lr|...],
               billing[monthly|one_time], price, currency, price_usd, fx_date,
               valid_from, valid_to, source_id, snapshot_id)   -- 只在价格变化时插入新行

events        (id, type[city_launch|geofence_change|price_change|regulatory|recall|
                    software_release|earnings|milestone], entity_id, occurred_at,
               title, summary, source_id, snapshot_id)

fx_rates      (date, currency, usd_rate)
collector_runs(id, collector, started_at, finished_at, status, error, snapshot_count)
```

数据量估计：几年下来也就几十万行，**不需要时序数据库**。用 Postgres 加 PostGIS（处理服务区多边形和面积计算）就够了。

---

## 5. 技术选型

### 方案 A（推荐）：轻量全栈

| 组件 | 选型 | 理由 |
|---|---|---|
| 采集 / 解析 | **Python 3.12**：httpx、Playwright、pandas/openpyxl、pdfplumber、shapely | 抓取和表格、PDF 解析的生态最好 |
| 调度 | 起步用 **GitHub Actions cron**，需要时迁到 VPS 上的 Prefect / APScheduler | 起步零运维、自带日志。注意 tesla.com 可能拦截云 IP，到时 Playwright 任务要放到固定 IP 的 VPS 上 |
| 数据库 | **PostgreSQL 16 + PostGIS**（Supabase 或 Neon 托管，或自托管 Docker） | 地理计算、JSON、关系模型一个库全搞定 |
| 原始快照 | Cloudflare R2 / S3 | 便宜，存档不过期 |
| LLM 抽取 | Claude API（结构化 JSON 输出 + 引用） | 处理财报和新闻这类非结构化数据 |
| 网站 | **Next.js + TypeScript**，**ECharts** 画时序图，**MapLibre GL** 画服务区地图（带时间滑块回放扩张过程） | 支持 ISR 增量静态生成，访问快；地图免费、不依赖 Mapbox 计费 |
| 部署 | Vercel 或 Cloudflare Pages | 免运维 |
| 告警 | 邮件 / Telegram / 飞书机器人 webhook | 按你的习惯选 |

### 方案 B（极简备选）：静态站

采集器把结果写进仓库里的 JSON / SQLite，GitHub Actions 定时跑完后重新构建静态网站，部署到 GitHub Pages 或 Cloudflare Pages。

- 优点：零服务器、零数据库成本，所有历史都在 git 里。
- 缺点：没有在线审核和手工录入的后台，LLM 抽取的结果只能靠 PR 审核；地图和复杂查询都要在构建时预计算。

**建议**：如果只是自己看、数据源不多，可以从 B 起步。如果要接 LLM 抽取和审核流程，或者打算公开网站，直接上 A。A 的数据模型可以完全照搬到 B。

---

## 6. 网站信息架构

1. **总览**：KPI 卡片（最新季度交付、FSD 活跃订阅、Robotaxi 累计里程（估算 / 实测分开显示）、运营城市数、服务区总面积、Cybercab 城市数、储能部署量），加上最近 30 天的事件时间线
2. **汽车销量**：全球季度趋势、国家 / 地区月度热力图、同比环比、中国周度、价格与等待时间（领先指标）
3. **Robotaxi**：城市地图和服务区多边形（时间滑块回放），面积曲线（Tesla 宣称值和第三方实测值对比），里程曲线，车队规模，NHTSA 事故数据
4. **Cybercab**：运营城市、产量里程碑、相关事件。未披露的指标明确标注
5. **FSD**：订阅量曲线；**全球价格表**（本币价格、折合美元、调价历史）；可用国家地图；监管进度；版本发布时间线
6. **能源与其他业务**：储能、超充网络、Semi / Optimus 里程碑
7. **数据方法说明**：每个指标的来源、更新频率、可信度等级（透明度页）
8. **/admin**（需要登录）：审核队列、手工录入、采集健康面板

---

## 7. 采集频率

| 频率 | 任务 |
|---|---|
| 每小时 | Robotaxi live 里程计数器 |
| 每日 | Robotaxi / Cybercab 城市列表、FSD 与车型各国价格、等待时间、库存、挪威 OFV、新闻 / 官方帖子抽取、汇率 |
| 每周 | 中国上险量（新闻抽取）、超充站数量、第三方服务区数据（视授权而定） |
| 每月 | 欧洲各国注册数据、CPCA、NHTSA SGO 与召回、美国估算 |
| 事件触发 | 季度 P&D 报告、财报 / 股东信（发布日加密抓取频率） |

---

## 8. 风险与合规

| 风险 | 应对 |
|---|---|
| tesla.com 反爬（Akamai） | 低频抓取、只抓公开页面、遵守 robots 和服务条款；不用住宅代理绕过封锁；被拦截时降级为手工录入 |
| Tesla App 私有接口 | **不做逆向**：违反服务条款，而且有封号风险。服务区数据走第三方授权或手工描边 |
| 第三方数据（robotaxitracker 等）的使用权 | 先看条款，最好联系作者取得授权；展示时注明来源 |
| 估算值被误读为事实 | 可信度字段贯穿数据库到 UI，图表上用颜色或虚线区分官方、估算、第三方 |
| 页面结构变化导致解析失败 | 采集健康告警，加上原始快照可以重跑 |
| 网站公开时的商标问题 | 不使用 Tesla logo，标注"非官方、与 Tesla 无关联" |

---

## 9. 分期路线

**Phase 1：MVP**
- 搭好数据模型和采集框架（适配器接口、快照、collector_runs）
- 6 个高价值采集器：IR 季度 P&D、Robotaxi/Cybercab 城市列表、安全报告页里程（估算 + 实测）、约 10 个国家的 FSD 价格、NHTSA SGO、手工录入
- 页面：总览、Robotaxi、FSD

**Phase 2：广度**
- 欧洲各国注册、CPCA、各国车价和等待时间
- 服务区 GeoJSON 版本化和地图回放
- 变化告警

**Phase 3：智能化与扩展**
- LLM 抽取新闻和财报，加上审核队列
- 能源、超充、召回、股价、事件时间线
- 方法说明页，决定是否公开发布

---

## 10. 需要你拍板的问题

1. **方案 A 还是方案 B**：要不要后台审核和 LLM 抽取？
2. **部署位置**：托管云（Vercel + Supabase，几乎免运维），还是自有 VPS 或本机？
3. **网站自用还是公开**：这会影响合规、商标、第三方数据授权的要求。
4. **付费数据和 API 预算**：比如 X API、行业估算数据。没有预算的话，这些靠新闻抽取替代。
5. **服务区边界数据**：联系第三方取得授权，还是接受手工描边（精度低一些，更新慢一些）？
6. **补充维度取舍**：第 2 节里哪些要放进 MVP？

---

## 11. 第一期实施记录（2026-12-18）

已采用方案 A。实施中对方案做了这些调整：

- **不用 PostGIS**：本地 Docker 里的 Postgres（pgvector 镜像）没有 PostGIS 扩展。服务区边界改存 GeoJSON（jsonb），面积在采集端计算。这样本地和服务器的 Postgres 都不用装扩展。
- **Tesla 官网拒绝自动访问**：tesla.com 和 ir.tesla.com 对脚本请求一律返回 403。第一期不绕过反爬，Robotaxi 城市、里程计数器、各国 FSD 价格改为后台手工录入，初始数据从媒体报道整理并附原文链接。
- **季度交付改走 SEC EDGAR**：特斯拉把 P&D 新闻稿作为 8-K 附件提交给 SEC，这是可以合规抓取的官方来源。SEC 要求请求头写明联系邮箱，填好 `SEC_USER_AGENT` 才会运行。
- **NHTSA 事故数据可以拆出 Cybercab**：SGO 报告里车型字段有单独的 Cybercab，可以按月统计 Cybercab 的事故报告数。
- **快照先存本地磁盘**（`data/snapshots`），之后再换 S3/R2。
- **后台登录用 cookie**：口令是 `ADMIN_TOKEN`。HTTP Basic 认证和 Next.js 的 Server Action 配合不稳定，所以没用。

---

## 附：调研参考（2026-12 的公开报道）

- Austin 服务区 12/2 扩张约 56%，到约 690 平方英里（Robotaxi Tracker 测量）：[Tesla North](https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/)、[Not a Tesla App](https://www.notateslaapp.com/news/5120/tesla-expands-austin-robotaxi-service-area-by-more-than-50)
- Live 里程计数器是估算值，12/15 约 1,462 万英里；实测里程 311 万（截至 10/18）：[Tesla North](https://teslanorth.com/2026/12/15/tesla-robotaxi-counter-14-million-estimated-miles/)、[Drive Tesla Canada](https://driveteslacanada.ca/robotaxi/tesla-robotaxi-safety-report-zero-injuries/)
- 实际可接单区域只占宣称区域的 59–78%（Geofence Tracker）：[EV Wire](https://evwire.com/p/tesla-robotaxi-geofence-tracker-door-to-door-pickups-69-percent-waymo-houston)
- 第三方追踪站：[robotaxitracker.com](https://robotaxitracker.com/)
- Cybercab 2026 年 4 月开始连续生产：[Electrek](https://electrek.co/2026/04/23/tesla-cybercab-production-starts-no-nhtsa-2500-vehicle-cap/)、[InsideEVs](https://insideevs.com/news/778232/tesla-cybercab-production-april-2026/)
- FSD 活跃订阅 174 万（Q3 2026）：[Electrek](https://electrek.co/2026/10/21/tesla-fsd-subscriptions-1-74-million-musk-pay-package/)
- 欧洲注册数据报道：[Electrek](https://electrek.co/2026/03/05/tesla-europe-february-2026-registrations-low-bar/)
