-- 2026-12-18 从 tesla.com 各国 Model Y 配置器读到的 FSD 月费（人工浏览录入）。
-- 美国、加拿大、墨西哥的订阅帮助页不列价格，但配置器的选装项里有。

-- 美国：价格与之前的媒体报道一致（99 美元），改为官方来源
update price_points
   set confidence = 'official', source_id = 'tesla_web',
       source_url = 'https://www.tesla.com/modely/design',
       note = '配置器选装项“Monthly Subscription $99 /mo”，首月试用后开始收费，不含税；一次性买断已于 2026 年 2 月停售'
 where country_id = 'US' and product = 'fsd_subscription' and valid_to is null and price = 99;

insert into price_points (country_id, product, billing, price, currency, valid_from, confidence, source_id, source_url, note)
select * from (values
 ('CA','fsd_subscription','monthly',99::numeric,'CAD','2026-12-18'::date,'official','tesla_web','https://www.tesla.com/en_CA/modely/design','配置器选装项，首月试用后开始收费'),
 ('MX','fsd_subscription','monthly',2299,'MXN','2026-12-18','official','tesla_web','https://www.tesla.com/es_MX/modely/design','配置器选装项，首月试用后开始收费')
) v(country_id, product, billing, price, currency, valid_from, confidence, source_id, source_url, note)
where not exists (select 1 from price_points p where p.country_id = v.country_id and p.product = v.product and p.valid_to is null);
