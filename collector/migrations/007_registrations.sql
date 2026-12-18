-- 各国新车登记（上牌）数据：比季度全球交付更细，可按国家、按月、按车型看

insert into sources (id, name, url, kind, priority, terms_note) values
 ('rdw',  '荷兰 RDW 开放数据（车辆登记）', 'https://opendata.rdw.nl/Voertuigen/Open-Data-RDW-Gekentekende_voertuigen/m9d7-ebf2', 'official', 10,
          '荷兰政府开放数据，Socrata API；当月数据实时增长'),
 ('kba',  '德国联邦机动车管理局 KBA（FZ10 月报）', 'https://www.kba.de/DE/Statistik/Fahrzeuge/Neuzulassungen/neuzulassungen_node.html', 'official', 10,
          '德国官方统计，每月初发布上月数据'),
 ('smmt', '英国汽车制造商与贸易商协会 SMMT', 'https://www.smmt.co.uk/vehicle-data/car-registrations/', 'official', 15,
          '行业协会发布的官方登记数，网页只保留最新一个月'),
 ('ofv',  '挪威道路交通信息中心 OFV', 'https://ofv.no/statistikk', 'official', 15,
          '每日更新；车型明细只列前 30 名')
on conflict (id) do nothing;

insert into metrics (key, name, unit, granularity, description) values
 ('registrations.tesla',          '特斯拉新车登记量',         'vehicles', 'month', '各国新乘用车首次登记（上牌）'),
 ('registrations.tesla_model_y',  '特斯拉 Model Y 新车登记量', 'vehicles', 'month', null),
 ('registrations.tesla_model_3',  '特斯拉 Model 3 新车登记量', 'vehicles', 'month', null),
 ('registrations.tesla_other',    '特斯拉其他车型新车登记量',  'vehicles', 'month', 'Model S/X、Cybertruck 等'),
 ('registrations.market',         '新乘用车登记总量',         'vehicles', 'month', '用于计算特斯拉市场份额')
on conflict (key) do nothing;
