-- Chủ cửa hàng mẫu (OWNER) cho môi trường demo/dev, cùng cách seed như admin/nhanvien1/khachhang1.
-- Chỉ tạo khi tài khoản mẫu 'admin' vẫn giữ mật khẩu mẫu (hash V3); dữ liệu thật đã đổi mật khẩu thì KHÔNG có Chủ cửa hàng,
-- Quản trị hệ thống tự tạo tài khoản Chủ cửa hàng qua màn hình tài khoản.
INSERT INTO tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro, da_xoa, ngay_xac_thuc_email)
SELECT 'owner', a.mat_khau, 'owner@fasearch.com', 'ACTIVE',
       (SELECT ma_vai_tro FROM vai_tro WHERE ten_vai_tro = 'OWNER' AND COALESCE(da_xoa, FALSE) = FALSE LIMIT 1),
       FALSE, NOW()
FROM tai_khoan a
WHERE a.ten_dang_nhap = 'admin'
  AND a.mat_khau = '$2a$10$N.zmdr9k7uOCQb376NoUnuTJ8iAt6Z5EHsM8lE9lBOsl7iKTVKIUi'
  AND NOT EXISTS (SELECT 1 FROM tai_khoan o WHERE o.ten_dang_nhap = 'owner')
  AND NOT EXISTS (SELECT 1 FROM tai_khoan o WHERE o.email = 'owner@fasearch.com');
