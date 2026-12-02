ALTER TABLE danh_muc ADD COLUMN IF NOT EXISTS ten_danh_muc_en VARCHAR(255);

WITH bases(name_vi, name_en) AS (
    VALUES ('áo thun', 'T-shirts'),
           ('áo khoác', 'Jackets'),
           ('áo nỉ', 'Sweatshirts'),
           ('áo len', 'Sweaters'),
           ('áo sơ mi', 'Shirts'),
           ('áo kiểu', 'Blouses'),
           ('áo kurta', 'Kurtas'),
           ('quần jeans', 'Jeans'),
           ('quần jean', 'Jeans'),
           ('quần short', 'Shorts'),
           ('quần tây', 'Trousers'),
           ('quần thể thao', 'Joggers'),
           ('hoodie', 'Hoodies')
), suffixes(name_vi, prefix_en) AS (
    VALUES (' nam', 'Men''s '),
           (' nữ', 'Women''s '),
           (' trẻ em', 'Kids'' '),
           (' cao cấp', 'Premium ')
), translations(name_vi, name_en) AS (
    SELECT name_vi, name_en FROM bases
    UNION ALL
    SELECT b.name_vi || s.name_vi, s.prefix_en || b.name_en FROM bases b CROSS JOIN suffixes s
    UNION ALL
    VALUES ('giày', 'Shoes'),
           ('váy', 'Dresses'),
           ('áo khoác & hoodie', 'Jackets & Hoodies'),
           ('quần', 'Pants'),
           ('phụ kiện', 'Accessories'),
           ('nón', 'Hats'),
           ('set/bộ', 'Sets'),
           ('áo sơ mi & polo', 'Shirts & Polos'),
           ('túi & balo', 'Bags & Backpacks'),
           ('khác', 'Other')
)
UPDATE danh_muc d
SET ten_danh_muc_en = t.name_en
FROM translations t
WHERE lower(regexp_replace(d.ten_danh_muc, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = t.name_vi;
