-- 状态和价格变化自动生成事件，不管是采集器、后台还是迁移文件写入，都不会漏记。
-- 以后人工录入城市上线或调价时，只写 service_areas / price_points，不要再手写同类事件，否则会重复。

-- Robotaxi / Cybercab 城市：新版本的状态是 live，且上一个版本不是 live（或没有上一个版本）
create function events_on_service_area() returns trigger language plpgsql as $$
declare
  prev_status text;
  city text;
begin
  if new.status <> 'live' then
    return new;
  end if;
  select status into prev_status from service_areas
   where city_id = new.city_id and service = new.service and id <> new.id
     and (valid_from < new.valid_from or (valid_from = new.valid_from and id < new.id))
   order by valid_from desc, id desc limit 1;
  if prev_status = 'live' then
    return new;
  end if;
  select coalesce(name_zh, name) into city from entities where id = new.city_id;
  insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
  values ('city_launch', new.city_id, new.valid_from,
          case new.service when 'cybercab' then 'Cybercab' else 'Robotaxi' end || ' 在' || city || '上线',
          new.note, new.source_id, new.source_url)
  on conflict do nothing;
  return new;
end $$;

create trigger service_area_events after insert on service_areas
  for each row execute function events_on_service_area();

-- FSD 等价格：同一国家、产品、计费方式的上一个版本价格不同
create function events_on_price_point() returns trigger language plpgsql as $$
declare
  prev record;
  country text;
  label text;
begin
  select price, currency into prev from price_points
   where country_id = new.country_id and product = new.product and billing = new.billing and id <> new.id
     and (valid_from < new.valid_from or (valid_from = new.valid_from and id < new.id))
   order by valid_from desc, id desc limit 1;
  if not found or (prev.price = new.price and prev.currency = new.currency) then
    return new;
  end if;
  select coalesce(name_zh, name) into country from entities where id = new.country_id;
  label := case new.product
             when 'fsd_subscription' then 'FSD 订阅'
             when 'fsd_purchase' then 'FSD 买断'
             else new.product end;
  insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
  values ('price_change', new.country_id, new.valid_from,
          country || ' ' || label || '调价：' || trim_scale(prev.price)::text || ' → ' || trim_scale(new.price)::text
            || ' ' || new.currency || case new.billing when 'monthly' then '/月' else '' end,
          new.note, new.source_id, new.source_url)
  on conflict do nothing;
  return new;
end $$;

create trigger price_point_events after insert on price_points
  for each row execute function events_on_price_point();

-- 补记：迁移 005 把沃斯堡标为已上线时没有写事件
insert into events (type, entity_id, occurred_at, title, summary, source_id, source_url)
values ('city_launch', 'us-tx-fort-worth', '2026-12-18', 'Robotaxi 在沃斯堡上线',
        '实际上线日未核实，这是首次在特斯拉官网观测到的日期', 'tesla_web', 'https://www.tesla.com/robotaxi')
on conflict do nothing;
