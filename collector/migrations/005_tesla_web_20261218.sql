-- 2026-12-18 用浏览器正常打开 tesla.com 公开页面读取的数据（人工核对后录入）。
-- 页面：/robotaxi、/robotaxi/safety、/fsd、各国 /support/full-self-driving-subscriptions

insert into entities (id, kind, name, name_zh, parent_id, currency, lat, lon) values
 ('IT', 'country', 'Italy', '意大利', 'europe', 'EUR', 42.8, 12.6),
 ('us-tx-fort-worth', 'city', 'Fort Worth, TX', '沃斯堡', 'US', null, 32.76, -97.33)
on conflict (id) do nothing;

insert into metrics (key, name, unit, granularity, description) values
 ('fsd.miles.cumulative', 'FSD 累计行驶里程', 'miles', 'point', 'tesla.com/fsd 计数器，按车队平均速度估算'),
 ('fsd.countries_available', 'FSD 可用国家数', 'countries', 'point', 'tesla.com/fsd 脚注列出的国家')
on conflict (key) do nothing;

-- Robotaxi 里程：实时计数器（估算）+ 安全报告实测（截至 2026-10-18，按城市）
insert into observations (metric_key, entity_id, as_of, value, unit, confidence, source_id, source_url, extracted_by, note) values
 ('robotaxi.miles.cumulative_estimated','global','2026-12-18','15421278','miles','official_estimate','tesla_web','https://www.tesla.com/robotaxi/safety','manual','实时计数器读数'),
 ('robotaxi.miles.cumulative_measured','global','2026-10-18','3112541','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual','22 Jan ~ 18 Oct 2026，无安全员的自动驾驶里程'),
 ('robotaxi.miles.cumulative_measured','us-tx-austin','2026-10-18','2118015','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual',null),
 ('robotaxi.miles.cumulative_measured','us-tx-dallas','2026-10-18','608130','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual',null),
 ('robotaxi.miles.cumulative_measured','us-tx-houston','2026-10-18','225964','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual',null),
 ('robotaxi.miles.cumulative_measured','us-fl-miami','2026-10-18','46262','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual',null),
 ('robotaxi.miles.cumulative_measured','us-fl-orlando','2026-10-18','61053','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual',null),
 ('robotaxi.miles.cumulative_measured','us-fl-tampa','2026-10-18','53117','miles','official','tesla_web','https://www.tesla.com/robotaxi/safety','manual',null),
 ('fsd.miles.cumulative','global','2026-12-18','19054450132','miles','official_estimate','tesla_web','https://www.tesla.com/fsd','manual','计数器读数'),
 ('fsd.countries_available','global','2026-12-18','24','countries','official','tesla_web','https://www.tesla.com/fsd','manual',
  '美、加、墨、波多黎各、澳、新西兰、韩、荷、立陶宛、爱沙尼亚、丹麦、比利时、斯洛文尼亚、捷克、克罗地亚、斯洛伐克、拉脱维亚、芬兰、意大利、中国、阿根廷、智利、哥伦比亚、乌拉圭')
on conflict do nothing;

-- 沃斯堡：官网列为已开通，此前缺失
insert into service_areas (city_id, service, status, valid_from, source_id, source_url, note)
select 'us-tx-fort-worth','robotaxi','live','2026-12-18','tesla_web','https://www.tesla.com/robotaxi','上线日未核实，此为首次观测日'
where not exists (select 1 from service_areas where city_id='us-tx-fort-worth' and valid_to is null);

-- FSD 订阅价格（官网支持页）
insert into price_points (country_id, product, billing, price, currency, valid_from, confidence, source_id, source_url, note)
select * from (values
 ('AU','fsd_subscription','monthly',149::numeric,'AUD','2026-12-18'::date,'official','tesla_web','https://www.tesla.com/en_AU/support/full-self-driving-subscriptions','从基础版 Autopilot 升级；已有增强版 Autopilot 为 75 澳元/月'),
 ('NZ','fsd_subscription','monthly',159,'NZD','2026-12-18','official','tesla_web','https://www.tesla.com/en_NZ/support/full-self-driving-subscriptions','从基础版 Autopilot 升级；已有增强版 Autopilot 为 80 纽元/月'),
 ('KR','fsd_subscription','monthly',150000,'KRW','2026-12-18','official','tesla_web','https://www.tesla.com/ko_KR/support/full-self-driving-subscriptions','从基础版 Autopilot 升级；已有增强版 Autopilot 为 75,000 韩元/月'),
 ('NL','fsd_subscription','monthly',99,'EUR','2026-12-18','official','tesla_web','https://www.tesla.com/nl_nl/support/tesla-assisted-driving/subscriptions','欧洲改名 Tesla Assisted Driving（TAD）'),
 ('IT','fsd_subscription','monthly',99,'EUR','2026-12-18','official','tesla_web','https://www.tesla.com/it_it/support/tesla-assisted-driving/subscriptions','欧洲改名 Tesla Assisted Driving（TAD）')
) v(country_id, product, billing, price, currency, valid_from, confidence, source_id, source_url, note)
where not exists (select 1 from price_points p where p.country_id = v.country_id and p.product = v.product and p.valid_to is null);
