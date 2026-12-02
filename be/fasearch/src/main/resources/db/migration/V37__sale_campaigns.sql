-- Sale campaigns (Black Friday and later events): time-boxed per-product discounts enforced server-side,
-- with an optional limited quantity per item. Orders remember which item they claimed so cancellation can restore it.
CREATE TABLE sale_campaign (
    id BIGSERIAL PRIMARY KEY,
    slug VARCHAR(100) NOT NULL UNIQUE,
    name_vi VARCHAR(150) NOT NULL,
    name_en VARCHAR(150) NOT NULL,
    description_vi VARCHAR(500),
    description_en VARCHAR(500),
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT ck_sale_campaign_window CHECK (ends_at > starts_at)
);

CREATE TABLE sale_campaign_item (
    id BIGSERIAL PRIMARY KEY,
    campaign_id BIGINT NOT NULL REFERENCES sale_campaign (id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES san_pham (ma_sp),
    sale_price NUMERIC(15, 2),
    percent_off INTEGER,
    quota INTEGER,
    sold INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT uq_sale_campaign_item UNIQUE (campaign_id, product_id),
    CONSTRAINT ck_sale_item_price_xor CHECK ((sale_price IS NULL) <> (percent_off IS NULL)),
    CONSTRAINT ck_sale_item_percent CHECK (percent_off IS NULL OR percent_off BETWEEN 1 AND 90),
    CONSTRAINT ck_sale_item_sale_price CHECK (sale_price IS NULL OR sale_price > 0),
    CONSTRAINT ck_sale_item_quota CHECK (quota IS NULL OR quota > 0),
    CONSTRAINT ck_sale_item_sold CHECK (sold >= 0 AND (quota IS NULL OR sold <= quota))
);
CREATE INDEX idx_sale_campaign_item_product ON sale_campaign_item (product_id);

ALTER TABLE ct_don_hang ADD COLUMN sale_item_id BIGINT REFERENCES sale_campaign_item (id) ON DELETE SET NULL;
CREATE INDEX idx_ct_don_hang_sale_item ON ct_don_hang (sale_item_id) WHERE sale_item_id IS NOT NULL;

INSERT INTO sale_campaign (slug, name_vi, name_en, description_vi, description_en, starts_at, ends_at)
SELECT 'black-friday-2026', 'Black Friday 2026', 'Black Friday 2026',
       'Giá sâu trong 11 ngày: một số mẫu chỉ có số suất giới hạn.',
       'Deep prices for 11 days, with a limited number of units on selected pieces.',
       TIMESTAMPTZ '2026-11-20 00:00:00+07', TIMESTAMPTZ '2026-11-30 23:59:00+07'
WHERE EXISTS (SELECT 1 FROM san_pham WHERE source_host = 'vansvietnam.com.vn' AND source_product_id = '55586048');

INSERT INTO sale_campaign_item (campaign_id, product_id, percent_off, quota, sold, sort_order)
SELECT c.id, p.ma_sp, v.pct, v.quota, v.sold, v.n
FROM (VALUES ('vansvietnam.com.vn','55586048',30,40,9,1),('vansvietnam.com.vn','20912098',25,NULL,0,2),('www.skechersvn.vn','8758649618667',20,30,0,3),('clownz.vn','47448460',35,NULL,0,4),('clownz.vn','20689934',30,50,12,5),('en.mlb-korea.com','15424908460132',25,NULL,0,6),('davies.vn','36808424',40,30,11,7),('ontop.com.vn','34288166',30,NULL,0,8),('davies.vn','37918923',25,NULL,0,9),('davies.vn','89068699',30,NULL,0,10),('nowsaigon.com','49527150',35,25,7,11),('teelab.vn','83499390',40,40,0,12),('rubies.vn','87450057',25,NULL,0,13),('dkmv.vn','63573874',30,NULL,0,14),('dkmv.vn','83228279',35,30,0,15),('dkmv.vn','80114818',40,NULL,0,16),('dkmv.vn','36216942',30,50,16,17),('ontop.com.vn','89685209',35,NULL,0,18),('en.mlb-korea.com','15424910884964',20,NULL,0,19),('rubies.vn','87888320',30,50,0,20),('rubies.vn','92941563',40,25,8,21),('dkmv.vn','62293799',50,20,6,22),('teelab.vn','89443391',35,40,0,23),('nowsaigon.com','21228608',45,30,10,24),('davies.vn','91363262',30,NULL,0,25),('rubies.vn','80047502',30,NULL,0,26),('rubies.vn','88206922',35,30,0,27),('teelab.vn','78266028',30,NULL,0,28),('rubies.vn','94518781',25,NULL,0,29),('degrey.vn','1075801601',40,20,5,30),('nowsaigon.com','89471423',30,NULL,0,31),('swe.vn','1077009121',35,25,0,32),('www.skechersvn.vn','9825935393003',25,NULL,0,33)) AS v(host, pid, pct, quota, sold, n)
JOIN san_pham p ON p.source_host = v.host AND p.source_product_id = v.pid
JOIN sale_campaign c ON c.slug = 'black-friday-2026';
