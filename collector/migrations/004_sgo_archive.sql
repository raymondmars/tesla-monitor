-- 接入 NHTSA SGO 归档文件（2021-07 ~ 2025-06-15 提交的报告）。
-- 记录每条报告来自哪个文件：archive = 修订前规则，current = 2025-06-16 起的第三次修订规则。
alter table nhtsa_sgo_incidents add column sgo_file text;
update nhtsa_sgo_incidents set sgo_file = 'current' where sgo_file is null;

insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url) values
 ('regulatory', 'US', '2025-06-16', 'NHTSA 事故报告规则（SGO 第三次修订）生效',
  '较轻事故的报告范围收窄、最严重事故的 1 天时限取消、无事故月份不再需要申报；前后的报告数不能直接比较',
  'media', 'https://environmentalhealthsafetybrief.sidley.com/2025/04/29/nhtsa-announces-new-policies-to-promote-autonomous-vehicles/')
on conflict do nothing;
