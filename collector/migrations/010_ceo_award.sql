-- 2025 CEO 薪酬方案（2025 CEO Performance Award）的经营目标，以及特斯拉在季度更新信里给出的产品时间表
-- 条款原文：Q3 2026 10-Q 附注「2025 CEO Performance Award」；进度数据来自季度更新信（8-K 附件 99.1）

-- 同一次运行里写入的多条数据（如更新信重述前后的数值）要能分出先后，canonical_observations 按 created_at 取最新
alter table observations alter column created_at set default clock_timestamp();

insert into metrics (key, name, unit, granularity, description) values
 ('fin.adjusted_ebitda',      '调整后 EBITDA',            'USD',      'quarter', '季度更新信口径：归母净利润 + 利息 + 所得税 + 折旧摊销减值 + 股权激励，2025 年起再扣除数字资产损益（此前季度按新口径重述，更早年份为旧口径）'),
 ('award.vehicles_delivered', '累计交付（薪酬方案口径）', 'vehicles', 'quarter', '公司成立以来交付给客户的新车，加上投入商业运营的无人驾驶 Robotaxi；季度更新信以百万辆、一位小数披露')
on conflict (key) do nothing;

-- 季度更新信处理记录（每封只解析一次）
create table sec_update_letters (
  accn        text primary key,
  filed       date not null,
  title       text,                 -- 例：Q3 2026 Update
  url         text not null,
  parsed_rows int not null default 0
);

-- 12 档股票：每档要求市值目标 + 若干项经营目标
create table ceo_award_tranches (
  tranche          int primary key,
  shares           bigint not null,
  market_cap_usd   numeric not null,
  ops_required     int not null,
  note             text
);
insert into ceo_award_tranches values
 (1, 35311992, 2.0e12, 1, null), (2, 35311992, 2.5e12, 2, null), (3, 35311992, 3.0e12, 3, null),
 (4, 35311992, 3.5e12, 4, null), (5, 35311992, 4.0e12, 5, null), (6, 35311992, 4.5e12, 6, null),
 (7, 35311992, 5.0e12, 7, null), (8, 35311992, 5.5e12, 8, null), (9, 35311992, 6.0e12, 9, null),
 (10, 35311992, 6.5e12, 10, null),
 (11, 35311992, 7.5e12, 11, '另需董事会批准 CEO 接班计划'),
 (12, 35311992, 8.5e12, 12, '另需董事会批准 CEO 接班计划');

-- 12 项经营目标
create table ceo_award_milestones (
  n           int primary key,
  label       text not null,
  target      numeric not null,
  unit        text not null,
  metric_key  text references metrics(key),   -- 用来衡量进度的指标；为空表示特斯拉尚未披露
  ttm         boolean not null default false,  -- true：按最近四个季度合计衡量
  note        text
);
insert into ceo_award_milestones values
 (1,  '累计交付 2,000 万辆',          20000000, 'vehicles',    'award.vehicles_delivered', false, '含投入商业运营的无人驾驶 Robotaxi'),
 (2,  'FSD 活跃订阅 1,000 万',        10000000, 'subscribers', 'fsd.subscribers.active',   false, '含一次性买断和月度订阅，不含免费试用'),
 (3,  '交付 100 万台 Optimus 机器人', 1000000,  'bots',        null,                       false, '特斯拉尚未披露交付数量'),
 (4,  '100 万辆 Robotaxi 商业运营',   1000000,  'vehicles',    null,                       false, '特斯拉尚未披露车队规模'),
 (5,  '调整后 EBITDA 500 亿美元',     5e10,     'USD',         'fin.adjusted_ebitda',      true,  '连续四个季度合计'),
 (6,  '调整后 EBITDA 800 亿美元',     8e10,     'USD',         'fin.adjusted_ebitda',      true,  '连续四个季度合计'),
 (7,  '调整后 EBITDA 1,300 亿美元',   1.3e11,   'USD',         'fin.adjusted_ebitda',      true,  '连续四个季度合计'),
 (8,  '调整后 EBITDA 2,100 亿美元',   2.1e11,   'USD',         'fin.adjusted_ebitda',      true,  '连续四个季度合计'),
 (9,  '调整后 EBITDA 3,000 亿美元',   3e11,     'USD',         'fin.adjusted_ebitda',      true,  '连续四个季度合计'),
 (10, '调整后 EBITDA 4,000 亿美元（第一次）', 4e11, 'USD',     'fin.adjusted_ebitda',      true,  '第 10–12 项要求在三个互不重叠的四季度区间各达到 4,000 亿美元'),
 (11, '调整后 EBITDA 4,000 亿美元（第二次）', 4e11, 'USD',     'fin.adjusted_ebitda',      true,  '第 10–12 项要求在三个互不重叠的四季度区间各达到 4,000 亿美元'),
 (12, '调整后 EBITDA 4,000 亿美元（第三次）', 4e11, 'USD',     'fin.adjusted_ebitda',      true,  '第 10–12 项要求在三个互不重叠的四季度区间各达到 4,000 亿美元');

-- 公开承诺：特斯拉在季度更新信里给出的时间表，以及后来披露的结果
create table commitments (
  id            serial primary key,
  area          text not null,          -- 汽车 / 储能 / Robotaxi / FSD / Optimus / 算力 / 电池
  claim         text not null,          -- 承诺内容（中文转述）
  made_on       date not null,
  made_in       text not null,          -- 出处，例：Q4 2024 更新信
  made_url      text,
  due_label     text not null,          -- 例：2025 年上半年
  due_date      date not null,          -- 期限最后一天，用于判断是否到期
  status        text not null check (status in ('pending','met','partial','late','missed','unclear')),
  status_note   text,
  status_url    text,
  checked_on    date not null,
  unique (claim, made_on)
);

insert into commitments (area, claim, made_on, made_in, made_url, due_label, due_date, status, status_note, status_url, checked_on) values
 ('汽车', '汽车业务在 2025 年恢复增长', '2025-01-29', 'Q4 2024 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025002993/', '2025 年', '2025-12-31', 'missed',
  '2025 年交付 1,636,129 辆，比 2024 年的 1,789,226 辆下降 8.6%', null, '2026-12-18'),
 ('储能', '2025 年储能装机同比增长至少 50%', '2025-01-29', 'Q4 2024 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025002993/', '2025 年', '2025-12-31', 'missed',
  '2025 年装机 46.7 GWh，2024 年 31.4 GWh，增长 49%，差一点达到', null, '2026-12-18'),
 ('汽车', '更便宜的新车型 2025 年上半年投产', '2025-01-29', 'Q4 2024 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025002993/', '2025 年上半年', '2025-06-30', 'late',
  '6 月首批试制；Model 3 / Model Y Standard 于 2025 年 10 月上市', null, '2026-12-18'),
 ('FSD', '2025 年在欧洲和中国推出 FSD（监督版）', '2025-01-29', 'Q4 2024 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025002993/', '2025 年', '2025-12-31', 'late',
  '欧洲：2026 年 4 月荷兰首个获批，到 Q3 2026 共 9 个欧盟国家；中国：截至 Q3 2026 仍在申请', null, '2026-12-18'),
 ('Robotaxi', '2025 年 6 月前在奥斯汀试点 Robotaxi', '2025-04-22', 'Q1 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025018851/', '2025 年 6 月', '2025-06-30', 'met',
  '2025 年 6 月在奥斯汀上线（起初有安全员随车）', null, '2026-12-18'),
 ('Robotaxi', '2026 年上半年扩展到达拉斯、休斯顿、凤凰城、迈阿密、奥兰多、坦帕、拉斯维加斯', '2026-01-28', 'Q4 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828026003837/', '2026 年上半年', '2026-06-30', 'partial',
  '到 Q2 2026 更新信：7 个城市里 5 个已无人运营（达拉斯、休斯顿、迈阿密、奥兰多、坦帕），凤凰城和拉斯维加斯仍在准备', null, '2026-12-18'),
 ('Robotaxi', 'Cybercab 2026 年开始量产', '2025-01-29', 'Q4 2024 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025002993/', '2026 年', '2026-12-31', 'met',
  'Q2 2026 在德州超级工厂开始生产，年产能 >12.5 万辆；2026 年 9 月 3 日加入奥斯汀 Robotaxi 车队', null, '2026-12-18'),
 ('汽车', 'Tesla Semi 2026 年开始量产', '2025-07-23', 'Q2 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025035738/', '2026 年', '2026-12-31', 'met',
  'Q3 2026 在内华达新产线开始量产，年产能 2.5 万辆', null, '2026-12-18'),
 ('储能', 'Megapack 3 / Megablock 2026 年在德州储能工厂投产', '2025-10-22', 'Q3 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025045861/', '2026 年', '2026-12-31', 'met',
  'Q3 2026 德州储能工厂开始生产，规划年产能 50 GWh', null, '2026-12-18'),
 ('Optimus', '2026 年第一季度发布第三代 Optimus', '2026-01-28', 'Q4 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828026003837/', '2026 年第一季度', '2026-03-31', 'unclear',
  'Q1 2026 更新信没有提到第三代发布', null, '2026-12-18'),
 ('Optimus', '2026 年底前在弗里蒙特开始生产 Optimus（规划年产 100 万台）', '2026-01-28', 'Q4 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828026003837/', '2026 年底', '2026-12-31', 'met',
  'Q3 2026 弗里蒙特高产能产线开始生产，状态为“早期爬坡”；交付数量未披露', null, '2026-12-18'),
 ('电池', '德州锂精炼厂 2025 年第四季度、内华达 LFP 电芯 2026 年第一季度投产', '2025-10-22', 'Q3 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828025045861/', '2026 年第一季度', '2026-03-31', 'met',
  '锂精炼 2025 年第四季度试产；LFP、正极材料和锂精炼在 Q1 2026 开始爬坡', null, '2026-12-18'),
 ('算力', '2026 年上半年德州现场训练算力翻倍以上', '2026-01-28', 'Q4 2025 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828026003837/', '2026 年上半年', '2026-06-30', 'met',
  'Q2 2026 更新信：上半年德州现场算力（按兆瓦计）已翻倍以上', null, '2026-12-18'),
 ('算力', '2026 年底训练算力达到 400 兆瓦', '2026-10-21', 'Q3 2026 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828026066738/', '2026 年底', '2026-12-31', 'pending',
  'Q3 2026 末：Cortex 1 >105 兆瓦、Cortex 2 >120 兆瓦，另有 40 兆瓦其他算力', null, '2026-12-18'),
 ('芯片', '奥斯汀晶圆厂 2027 年开始设备调试', '2026-10-21', 'Q3 2026 更新信',
  'https://www.sec.gov/Archives/edgar/data/1318605/000162828026066738/', '2027 年', '2027-12-31', 'pending',
  'Q3 2026 仍在建设', null, '2026-12-18');
