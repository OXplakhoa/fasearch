-- Seasonal collections: curated sets of published products, public read and ADMIN/STAFF management.
CREATE TABLE collection (
    id BIGSERIAL PRIMARY KEY,
    slug VARCHAR(100) NOT NULL UNIQUE,
    name_vi VARCHAR(150) NOT NULL,
    name_en VARCHAR(150) NOT NULL,
    season VARCHAR(30) NOT NULL,
    description_vi VARCHAR(500),
    description_en VARCHAR(500),
    hero_image VARCHAR(255),
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE collection_product (
    collection_id BIGINT NOT NULL REFERENCES collection (id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES san_pham (ma_sp),
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (collection_id, product_id)
);
CREATE INDEX idx_collection_product_product ON collection_product (product_id);

INSERT INTO collection (slug, name_vi, name_en, season, description_vi, description_en, hero_image, sort_order)
SELECT 'thu-dong-2026', 'Thu Đông 2026', 'Autumn Winter 2026', 'AUTUMN_WINTER', 'Áo khoác, hoodie và quần dài cho những ngày se lạnh.', 'Jackets, hoodies and long pants for the cooler days.', (SELECT hinh_anh_sp FROM san_pham WHERE source_host='dirtycoins.vn' AND source_product_id='1077161056'), 1
WHERE EXISTS (SELECT 1 FROM san_pham WHERE source_host='dirtycoins.vn' AND source_product_id='1077161056');
INSERT INTO collection_product (collection_id, product_id, sort_order)
SELECT c.id, p.ma_sp, v.n FROM (VALUES ('dirtycoins.vn','1078060288',1),('dirtycoins.vn','1077161069',2),('dirtycoins.vn','1077161067',3),('dirtycoins.vn','1077161058',4),('dirtycoins.vn','1077161056',5),('dirtycoins.vn','1076936554',6),('degrey.vn','1078127735',7),('degrey.vn','1078127661',8),('degrey.vn','1077976561',9),('degrey.vn','1077890278',10),('degrey.vn','1077890082',11),('swe.vn','1077971020',12),('swe.vn','1077971003',13),('swe.vn','1077159013',14),('teelab.vn','96604643',15),('teelab.vn','93200953',16),('teelab.vn','93200946',17),('teelab.vn','93021460',18),('teelab.vn','92495029',19),('teelab.vn','92495027',20),('davies.vn','94707978',21),('davies.vn','94707518',22),('davies.vn','93664342',23),('davies.vn','93664209',24),('nowsaigon.com','96585841',25)) AS v(host, pid, n)
JOIN san_pham p ON p.source_host=v.host AND p.source_product_id=v.pid
JOIN collection c ON c.slug='thu-dong-2026';

INSERT INTO collection (slug, name_vi, name_en, season, description_vi, description_en, hero_image, sort_order)
SELECT 'xuan-he-2026', 'Xuân Hè 2026', 'Spring Summer 2026', 'SPRING_SUMMER', 'Áo thun, quần short và váy nhẹ cho ngày nắng.', 'Light tees, shorts and dresses for sunny days.', (SELECT hinh_anh_sp FROM san_pham WHERE source_host='dkmv.vn' AND source_product_id='37551427'), 2
WHERE EXISTS (SELECT 1 FROM san_pham WHERE source_host='dkmv.vn' AND source_product_id='37551427');
INSERT INTO collection_product (collection_id, product_id, sort_order)
SELECT c.id, p.ma_sp, v.n FROM (VALUES ('dkmv.vn','37551725',1),('dkmv.vn','37551639',2),('dkmv.vn','37551544',3),('dkmv.vn','37551427',4),('dkmv.vn','35805742',5),('dkmv.vn','35728480',6),('davies.vn','95981494',7),('davies.vn','94708588',8),('davies.vn','26429845',9),('davies.vn','26207147',10),('davies.vn','26207070',11),('swe.vn','1078257584',12),('swe.vn','1077541424',13),('swe.vn','1077541318',14),('swe.vn','1077541288',15),('dirtycoins.vn','1077161066',16),('dirtycoins.vn','1077161065',17),('dirtycoins.vn','1077161064',18),('degrey.vn','1077976141',19),('degrey.vn','1077976121',20),('degrey.vn','1077976012',21),('degrey.vn','1077974019',22),('nowsaigon.com','97405864',23),('nowsaigon.com','97405705',24),('nowsaigon.com','96586241',25),('nowsaigon.com','96586230',26)) AS v(host, pid, n)
JOIN san_pham p ON p.source_host=v.host AND p.source_product_id=v.pid
JOIN collection c ON c.slug='xuan-he-2026';

INSERT INTO collection (slug, name_vi, name_en, season, description_vi, description_en, hero_image, sort_order)
SELECT 'tet-2027', 'Tết 2027', 'Lunar New Year 2027', 'LUNAR_NEW_YEAR', 'Áo dài, áo gấm và đầm đỏ cho mùa xuân đoàn viên.', 'Ao dai, brocade tops and red dresses for the new year.', (SELECT hinh_anh_sp FROM san_pham WHERE source_host='rubies.vn' AND source_product_id='96982448'), 3
WHERE EXISTS (SELECT 1 FROM san_pham WHERE source_host='rubies.vn' AND source_product_id='96982448');
INSERT INTO collection_product (collection_id, product_id, sort_order)
SELECT c.id, p.ma_sp, v.n FROM (VALUES ('rubies.vn','98001385',1),('rubies.vn','97666780',2),('rubies.vn','97133193',3),('rubies.vn','97000690',4),('rubies.vn','96983088',5),('rubies.vn','96982448',6),('rubies.vn','96892309',7),('rubies.vn','96811424',8),('rubies.vn','96780952',9),('rubies.vn','96668552',10),('rubies.vn','96610557',11),('rubies.vn','95704106',12),('rubies.vn','96973576',13),('rubies.vn','96968728',14),('rubies.vn','95688229',15),('rubies.vn','74762467',16),('rubies.vn','72311644',17),('rubies.vn','71133244',18)) AS v(host, pid, n)
JOIN san_pham p ON p.source_host=v.host AND p.source_product_id=v.pid
JOIN collection c ON c.slug='tet-2027';

INSERT INTO collection (slug, name_vi, name_en, season, description_vi, description_en, hero_image, sort_order)
SELECT 'le-hoi-2026', 'Quà tặng lễ hội 2026', 'Holiday Gifts 2026', 'HOLIDAY', 'Túi, balo, nón và phụ kiện nhỏ để tặng và để dành.', 'Bags, backpacks, caps and small accessories to give or keep.', (SELECT hinh_anh_sp FROM san_pham WHERE source_host='dkmv.vn' AND source_product_id='39247651'), 4
WHERE EXISTS (SELECT 1 FROM san_pham WHERE source_host='dkmv.vn' AND source_product_id='39247651');
INSERT INTO collection_product (collection_id, product_id, sort_order)
SELECT c.id, p.ma_sp, v.n FROM (VALUES ('dkmv.vn','39247667',1),('dkmv.vn','39247651',2),('dkmv.vn','39247625',3),('dkmv.vn','39247611',4),('dkmv.vn','37352622',5),('dkmv.vn','36995084',6),('dkmv.vn','36258077',7),('dkmv.vn','36216942',8),('dirtycoins.vn','1078032599',9),('dirtycoins.vn','1077379812',10),('dirtycoins.vn','1077161072',11),('dirtycoins.vn','1077161071',12),('dirtycoins.vn','1077161070',13),('davies.vn','24402037',14),('davies.vn','23189167',15),('davies.vn','23189155',16),('davies.vn','23189134',17),('swe.vn','1077946564',18),('teelab.vn','93924290',19)) AS v(host, pid, n)
JOIN san_pham p ON p.source_host=v.host AND p.source_product_id=v.pid
JOIN collection c ON c.slug='le-hoi-2026';
