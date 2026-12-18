-- 初始种子数据：2026-12 调研时从媒体报道整理，用于让网站一上线就有历史。
-- 全部 extracted_by='seed'，source_url 指向原文，建议在 /admin 核对后再依赖。
-- Tesla 官网自动采集目前被反爬拦截，这些指标后续靠手工录入或浏览器采集补充。

-- Robotaxi 累计里程（Tesla live counter 的读数，属于官方估算）
insert into observations (metric_key, entity_id, as_of, value, unit, confidence, source_id, source_url, quote, extracted_by, note) values
 ('robotaxi.miles.cumulative_estimated','global','2026-11-24','6000000','miles','official_estimate','media',
  'https://teslanorth.com/2026/11/24/tesla-robotaxi-surpasses-6-million-miles-on-its-live-counter', null, 'seed', '报道为“超过 600 万”'),
 ('robotaxi.miles.cumulative_estimated','global','2026-12-02','10000000','miles','official_estimate','media',
  'https://teslanorth.com/2026/12/02/tesla-robotaxi-10-million-autonomous-miles/', null, 'seed', 'Tesla 宣布超过 1,000 万'),
 ('robotaxi.miles.cumulative_estimated','global','2026-12-06','11000000','miles','official_estimate','media',
  'https://teslanorth.com/2026/12/06/teslas-robotaxi-counter-tops-11-million-miles-ahead-of-miami-debut/', null, 'seed', '报道为“超过 1,100 万”'),
 ('robotaxi.miles.cumulative_estimated','global','2026-12-10','12000000','miles','official_estimate','media',
  'https://teslanorth.com/2026/12/10/teslas-robotaxi-counter-passes-12-million-estimated-miles', null, 'seed', '报道为“超过 1,200 万”'),
 ('robotaxi.miles.cumulative_estimated','global','2026-12-15','14616250','miles','official_estimate','media',
  'https://teslanorth.com/2026/12/15/tesla-robotaxi-counter-14-million-estimated-miles/', null, 'seed', null),
 ('robotaxi.miles.cumulative_measured','global','2026-10-18','3112541','miles','official','media',
  'https://driveteslacanada.ca/robotaxi/tesla-robotaxi-safety-report-zero-injuries/', null, 'seed', '安全报告实测里程，截至 10/18');

-- 服务区面积（Robotaxi Tracker 测绘，经媒体转述）
insert into observations (metric_key, entity_id, as_of, value, unit, confidence, source_id, source_url, extracted_by, note) values
 ('robotaxi.service_area','us-tx-austin','2026-11-09','442.5','sq_mi','third_party','media',
  'https://teslanorth.com/2026/11/09/tesla-austin-robotaxi-area-expansion-442', 'seed', 'Robotaxi Tracker 测绘'),
 ('robotaxi.service_area','us-tx-austin','2026-12-02','690.1','sq_mi','third_party','media',
  'https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', 'seed', 'Robotaxi Tracker 测绘；并非全部区域可实际下单'),
 ('robotaxi.service_area','us-tx-san-antonio','2026-11-09','274','sq_mi','reported','media',
  'https://thinkev.ca/blog/tesla-launches-robotaxi-in-san-antonio-with-a-274-sq-mi-geofence-on-paper', 'seed', '“纸面”面积');

-- FSD 活跃订阅（Tesla 财报披露，经媒体转述）
insert into observations (metric_key, entity_id, period_start, period_end, as_of, value, unit, confidence, source_id, source_url, extracted_by, note) values
 ('fsd.subscribers.active','global','2025-10-01','2025-12-31','2025-12-31','1100000','subscribers','official','media',
  'https://insideevs.com/news/785765/tesla-fsd-subs-2025-finances/', 'seed', '首次披露，约 110 万'),
 ('fsd.subscribers.active','global','2026-04-01','2026-06-30','2026-06-30','1480000','subscribers','official','media',
  'https://notateslaapp.com/news/4483/tesla-fsd-reaches-148-million-active-subscriptions', 'seed', null),
 ('fsd.subscribers.active','global','2026-07-01','2026-09-30','2026-09-30','1740000','subscribers','official','media',
  'https://electrek.co/2026/10/21/tesla-fsd-subscriptions-1-74-million-musk-pay-package/', 'seed', '同比 +67%');

-- 运营城市（截至 2026-12-15 的报道）。上线日不确定的城市，valid_from 用“首次观测日”，见 note。
insert into service_areas (city_id, service, status, valid_from, source_id, source_url, note) values
 ('us-tx-austin',      'robotaxi','live','2025-06-22','media','https://electrek.co/guides/tesla-robotaxi/', null),
 ('us-ca-bay-area',    'robotaxi','live','2025-07-31','media','https://electrek.co/guides/tesla-robotaxi/', '加州为带安全员的网约车服务'),
 ('us-tx-dallas',      'robotaxi','live','2026-12-15','media','https://www.notateslaapp.com/news/4632/tesla-expands-robotaxi-geofences-in-dallas-and-austin', '上线日未核实，此为首次观测日'),
 ('us-tx-houston',     'robotaxi','live','2026-12-15','media','https://evwire.com/p/tesla-robotaxi-geofence-tracker-door-to-door-pickups-69-percent-waymo-houston', '上线日未核实，此为首次观测日'),
 ('us-tx-san-antonio', 'robotaxi','live','2026-11-09','media','https://electrek.co/2026/11/09/tesla-robotaxi-san-antonio-launch-geofence/', null),
 ('us-fl-miami',       'robotaxi','live','2026-12-15','media','https://electrek.co/2026/07/03/tesla-robotaxi-miami-service-area-map/', '上线日未核实，此为首次观测日'),
 ('us-fl-orlando',     'robotaxi','live','2026-12-15','media','https://www.notateslaapp.com/news/4748/teslas-active-robotaxi-markets-and-their-sizes', '上线日未核实，此为首次观测日'),
 ('us-fl-tampa',       'robotaxi','live','2026-12-15','media','https://www.notateslaapp.com/news/4748/teslas-active-robotaxi-markets-and-their-sizes', '上线日未核实，此为首次观测日'),
 ('us-nv-las-vegas',   'robotaxi','coming_soon','2026-12-15','media','https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', '安全报告页列为 coming soon'),
 ('us-fl-jacksonville','robotaxi','coming_soon','2026-12-15','media','https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', '安全报告页列为 coming soon'),
 ('us-az-phoenix',     'robotaxi','coming_soon','2026-12-15','media','https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', '安全报告页列为 coming soon'),
 ('us-tx-austin',      'cybercab','live','2026-12-15','media','https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', '上线日未核实，此为首次观测日'),
 ('us-tx-dallas',      'cybercab','live','2026-12-15','media','https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', '上线日未核实，此为首次观测日'),
 ('us-fl-miami',       'cybercab','live','2026-12-15','media','https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/', '上线日未核实，此为首次观测日');

-- FSD 价格：目前只核实到美国
insert into price_points (country_id, product, billing, price, currency, valid_from, confidence, source_id, source_url, note) values
 ('US','fsd_subscription','monthly',99,'USD','2026-12-15','reported','media',
  'https://electrek.co/2026/10/21/tesla-fsd-subscriptions-1-74-million-musk-pay-package/', '新用户只能订阅；一次性买断已于 2026 年 2 月停售');

insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url) values
 ('milestone','global','2026-04-23','Cybercab 在 Giga Texas 开始连续生产','产量初期很慢，年底前计划加速；不受 NHTSA 2,500 辆豁免上限约束','media',
  'https://electrek.co/2026/04/23/tesla-cybercab-production-starts-no-nhtsa-2500-vehicle-cap/'),
 ('earnings','global','2026-10-21','Q3 财报：FSD 活跃订阅 174 万','同比 +67%，含早期买断用户','media',
  'https://electrek.co/2026/10/21/tesla-fsd-subscriptions-1-74-million-musk-pay-package/'),
 ('city_launch','us-tx-san-antonio','2026-11-09','Robotaxi 在圣安东尼奥上线','纸面服务区约 274 平方英里','media',
  'https://electrek.co/2026/11/09/tesla-robotaxi-san-antonio-launch-geofence/'),
 ('geofence_change','us-tx-austin','2026-11-09','奥斯汀服务区扩张至约 442 平方英里','Robotaxi Tracker 测绘','media',
  'https://teslanorth.com/2026/11/09/tesla-austin-robotaxi-area-expansion-442'),
 ('milestone','global','2026-12-02','Robotaxi 累计里程超过 1,000 万英里','live counter 为按当前速度的估算值','media',
  'https://teslanorth.com/2026/12/02/tesla-robotaxi-10-million-autonomous-miles/'),
 ('geofence_change','us-tx-austin','2026-12-02','奥斯汀服务区扩张约 56%，至约 690 平方英里','主要向北扩展，接近 Georgetown；Tesla 未单独公布新边界','media',
  'https://teslanorth.com/2026/12/02/tesla-austin-robotaxi-service-area-december-expansion/');
