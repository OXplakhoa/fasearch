-- =============================================================================
-- V60: HAI TẦNG TRUY CẬP (OWNER / SYSTEM_ADMIN / STAFF / CUSTOMER) + VAI TRÒ TÙY CHỈNH (ADR 0003)
-- =============================================================================

-- 1. Nâng cấp tầng cố định trong bảng vai_tro:
--    ADMIN -> SYSTEM_ADMIN (quản trị hệ thống, tách khỏi dữ liệu nghiệp vụ)
--    Bổ sung OWNER (Chủ cửa hàng) nếu chưa có. Không tạo tài khoản OWNER mẫu ở đây.
DO $$
DECLARE
    admin_id BIGINT;
    sys_admin_id BIGINT;
BEGIN
    SELECT ma_vai_tro INTO admin_id
    FROM vai_tro
    WHERE ten_vai_tro = 'ADMIN' AND COALESCE(da_xoa, FALSE) = FALSE
    LIMIT 1;

    SELECT ma_vai_tro INTO sys_admin_id
    FROM vai_tro
    WHERE ten_vai_tro = 'SYSTEM_ADMIN' AND COALESCE(da_xoa, FALSE) = FALSE
    LIMIT 1;

    IF admin_id IS NOT NULL AND sys_admin_id IS NOT NULL THEN
        UPDATE tai_khoan SET ma_vai_tro = sys_admin_id WHERE ma_vai_tro = admin_id;
        UPDATE vai_tro SET da_xoa = TRUE WHERE ma_vai_tro = admin_id;
    ELSIF admin_id IS NOT NULL THEN
        UPDATE vai_tro
           SET ten_vai_tro = 'SYSTEM_ADMIN',
               quyen = 'Quản trị hệ thống (tài khoản, sao lưu, cấu hình, nhật ký hệ thống, sức khỏe AI)'
         WHERE ma_vai_tro = admin_id;
    END IF;
END $$;

INSERT INTO vai_tro (ten_vai_tro, quyen, da_xoa)
SELECT 'SYSTEM_ADMIN', 'Quản trị hệ thống (tài khoản, sao lưu, cấu hình, nhật ký hệ thống, sức khỏe AI)', FALSE
WHERE NOT EXISTS (SELECT 1 FROM vai_tro WHERE ten_vai_tro = 'SYSTEM_ADMIN' AND COALESCE(da_xoa, FALSE) = FALSE);

INSERT INTO vai_tro (ten_vai_tro, quyen, da_xoa)
SELECT 'OWNER', 'Chủ cửa hàng (toàn quyền nghiệp vụ, tạo và gán vai trò nhân viên)', FALSE
WHERE NOT EXISTS (SELECT 1 FROM vai_tro WHERE ten_vai_tro = 'OWNER' AND COALESCE(da_xoa, FALSE) = FALSE);

INSERT INTO vai_tro (ten_vai_tro, quyen, da_xoa)
SELECT 'STAFF', 'Nhân viên cửa hàng (quyền theo hợp các Vai trò được gán)', FALSE
WHERE NOT EXISTS (SELECT 1 FROM vai_tro WHERE ten_vai_tro = 'STAFF' AND COALESCE(da_xoa, FALSE) = FALSE);

INSERT INTO vai_tro (ten_vai_tro, quyen, da_xoa)
SELECT 'CUSTOMER', 'Khách hàng mua sắm', FALSE
WHERE NOT EXISTS (SELECT 1 FROM vai_tro WHERE ten_vai_tro = 'CUSTOMER' AND COALESCE(da_xoa, FALSE) = FALSE);

-- 2. Tạo bảng Vai trò tùy chỉnh cho nhân viên
CREATE TABLE IF NOT EXISTS roles (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    is_template BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_roles_name_lower ON roles (LOWER(BTRIM(name)));

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_code VARCHAR(64) NOT NULL,
    PRIMARY KEY (role_id, permission_code)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON role_permissions (role_id);

CREATE TABLE IF NOT EXISTS user_roles (
    account_id BIGINT NOT NULL REFERENCES tai_khoan(ma_tk) ON DELETE CASCADE,
    role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    assigned_by BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    PRIMARY KEY (account_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_account_id ON user_roles (account_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON user_roles (role_id);

-- 3. Seed 4 vai trò mẫu (có thể chỉnh sửa / sao chép)
INSERT INTO roles (name, description, is_template)
VALUES
    ('Kinh doanh', 'Sản phẩm, giá bán, khuyến mãi, xử lý tìm hàng và duyệt báo giá', TRUE),
    ('Vận hành / Kho', 'Xử lý đơn hàng, bán tại quầy POS, tồn kho, kiểm kê và đổi trả', TRUE),
    ('Kế toán', 'Xem báo cáo doanh thu, xuất CSV, xem đơn hàng và hoàn tiền đổi trả', TRUE),
    ('Nội dung', 'Chỉnh sửa nội dung sản phẩm, hình ảnh, bản dịch và duyệt làm giàu danh mục', TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code
FROM roles r
CROSS JOIN (VALUES
    ('PRODUCT_VIEW'), ('PRODUCT_EDIT'), ('PRODUCT_PUBLISH'), ('PRODUCT_IMPORT'),
    ('CATEGORY_MANAGE'), ('REVIEW_MODERATE'), ('PROMOTION_VIEW'), ('PROMOTION_MANAGE'),
    ('LOYALTY_POLICY_VIEW'), ('LOYALTY_POLICY_MANAGE'),
    ('CUSTOMER_VIEW'), ('CUSTOMER_CREATE'), ('CUSTOMER_EDIT'),
    ('SOURCING_HANDLE'), ('QUOTE_APPROVE')
) AS p(code)
WHERE LOWER(BTRIM(r.name)) = LOWER('Kinh doanh')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code
FROM roles r
CROSS JOIN (VALUES
    ('ORDER_VIEW'), ('ORDER_UPDATE_STATUS'), ('ORDER_CANCEL'), ('ORDER_COLLECT_CASH'), ('POS_USE'),
    ('RETURN_VIEW'), ('RETURN_PROCESS'),
    ('PRODUCT_VIEW'), ('INVENTORY_VIEW'), ('INVENTORY_RECEIPT_CREATE'), ('STOCKTAKE_CREATE'), ('INVENTORY_RECONCILE'),
    ('CUSTOMER_VIEW')
) AS p(code)
WHERE LOWER(BTRIM(r.name)) = LOWER('Vận hành / Kho')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code
FROM roles r
CROSS JOIN (VALUES
    ('REPORT_VIEW'), ('DATA_EXPORT'), ('ORDER_VIEW'), ('RETURN_VIEW'), ('RETURN_REFUND')
) AS p(code)
WHERE LOWER(BTRIM(r.name)) = LOWER('Kế toán')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code
FROM roles r
CROSS JOIN (VALUES
    ('PRODUCT_VIEW'), ('PRODUCT_EDIT'), ('CATEGORY_MANAGE'), ('REVIEW_MODERATE'),
    ('TRANSLATION_EDIT'), ('CATALOG_ENRICH_REVIEW')
) AS p(code)
WHERE LOWER(BTRIM(r.name)) = LOWER('Nội dung')
ON CONFLICT DO NOTHING;

-- 4. Di chuyển các tài khoản STAFF hiện có sang Role "Quản lý cửa hàng" giữ nguyên bộ quyền quyen_vai_tro cũ
INSERT INTO roles (name, description, is_template)
SELECT 'Quản lý cửa hàng', 'Vai trò được tạo tự động khi chuyển đổi từ bộ quyền Quản lý trước đây', FALSE
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE LOWER(BTRIM(name)) = LOWER('Quản lý cửa hàng'));

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, q.ma_quyen
FROM roles r
JOIN quyen_vai_tro q ON TRUE
JOIN vai_tro v ON v.ma_vai_tro = q.ma_vai_tro AND v.ten_vai_tro = 'STAFF'
WHERE LOWER(BTRIM(r.name)) = LOWER('Quản lý cửa hàng')
ON CONFLICT DO NOTHING;

INSERT INTO user_roles (account_id, role_id)
SELECT t.ma_tk, r.id
FROM tai_khoan t
JOIN vai_tro v ON v.ma_vai_tro = t.ma_vai_tro
JOIN roles r ON LOWER(BTRIM(r.name)) = LOWER('Quản lý cửa hàng')
WHERE v.ten_vai_tro = 'STAFF'
ON CONFLICT DO NOTHING;

DELETE FROM user_roles ur
USING tai_khoan t, vai_tro v
WHERE ur.account_id = t.ma_tk
  AND t.ma_vai_tro = v.ma_vai_tro
  AND v.ten_vai_tro IN ('SYSTEM_ADMIN', 'CUSTOMER');

-- 5. Gắn trigger nhật ký hoạt động cho roles, role_permissions, user_roles (sau khi seed xong)
DROP TRIGGER IF EXISTS activity_roles ON roles;
CREATE TRIGGER activity_roles
    AFTER INSERT OR UPDATE OR DELETE ON roles
    FOR EACH ROW EXECUTE FUNCTION capture_activity('ROLE', 'id', 'name', 'name,description,is_template');

DROP TRIGGER IF EXISTS activity_role_permissions ON role_permissions;
CREATE TRIGGER activity_role_permissions
    AFTER INSERT OR UPDATE OR DELETE ON role_permissions
    FOR EACH ROW EXECUTE FUNCTION capture_activity('ROLE_PERMISSION', 'role_id', 'permission_code', 'permission_code');

DROP TRIGGER IF EXISTS activity_user_roles ON user_roles;
CREATE TRIGGER activity_user_roles
    AFTER INSERT OR UPDATE OR DELETE ON user_roles
    FOR EACH ROW EXECUTE FUNCTION capture_activity('USER_ROLE', 'account_id', 'role_id', 'account_id,role_id');
