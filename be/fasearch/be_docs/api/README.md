# TÀI LIỆU ĐẶC TẢ API HỆ THỐNG (FA SEARCH BACKEND)

Tài liệu này tổng hợp toàn bộ thông số kỹ thuật, cấu trúc Request, Response và quy chuẩn giao tiếp API của hệ thống **FaSearch Backend**.

> 📌 **Tài liệu liên quan:**
> - Danh mục chức năng, ma trận Role (RBAC) & Tiến độ: **[module.md](../module.md)**
> - Hướng dẫn quy tắc phát triển dành cho Agent: **[AGENTS.md](../../AGENTS.md)**

---

## I. MỤC LỤC CÁC PHÂN HỆ API

| STT | Phân hệ (Module) | File tài liệu | Mô tả |
| :---: | :--- | :--- | :--- |
| 1 | **Xác thực & Tài khoản** | [api-auth.md](./api-auth.md) | Đăng nhập, đăng ký, quên / đặt lại mật khẩu, xác thực email, quản lý tài khoản, phân quyền theo vai trò (PERM) |
| 2 | **Người dùng & Khách hàng** | [api-user.md](./api-user.md) | Hồ sơ khách hàng, nhân viên, tích điểm, điều chỉnh / tính lại điểm và hạng thành viên |
| 3 | **Sản phẩm & Danh mục** | [api-product.md](./api-product.md) | Danh mục, sản phẩm, biến thể SKU, mã vạch Barcode, ảnh sản phẩm, tra cứu POS, tra cứu mã quét khi lập phiếu kho |
| 4 | **Bản nháp & Xuất bản** | [api-publish.md](./api-publish.md) | Bản nháp sản phẩm, nhập từ URL, xuất bản / gỡ xuất bản & đồng bộ AI |
| 5 | **Thương hiệu** | [api-brand.md](./api-brand.md) | Danh sách thương hiệu công khai & logo |
| 6 | **Tìm kiếm thông minh (AI)** | [api-search.md](./api-search.md) | Tìm kiếm tự nhiên NLP, tìm kiếm bằng ảnh, đa phương thức, lịch sử tìm kiếm & yêu thích |
| 7 | **Kho hàng & Tồn kho** | [api-inventory.md](./api-inventory.md) | Tra cứu tồn, nhập kho, xuất hủy/chuyển kho, kiểm kê |
| 8 | **Đơn hàng & Giỏ hàng** | [api-order.md](./api-order.md) | Giỏ hàng, báo giá ưu đãi, đặt hàng Online, POS đơn tạm, cập nhật trạng thái đơn |
| 9 | **Vận chuyển & Bản đồ** | [api-shipping.md](./api-shipping.md) | Tính phí vận chuyển, gợi ý địa chỉ, tọa độ giao hàng, miễn phí ship |
| 10 | **Thanh toán & Hóa đơn** | [api-payment.md](./api-payment.md) | Tính tiền, xuất hóa đơn, thanh toán Stripe / VNPAY |
| 11 | **Khuyến mãi & Giảm giá** | [api-promotion.md](./api-promotion.md) | Chương trình khuyến mãi, phát hành mã voucher, ưu đãi công khai |
| 12 | **Đổi / Trả hàng** | [api-return.md](./api-return.md) | Yêu cầu trả hàng, duyệt/nhận hàng, hoàn tiền Stripe test/thủ công có chứng từ, kho và điểm |
| — | **Đổi/trả (chỉ dẫn)** | [api-returnorder.md](./api-returnorder.md) | Chỉ dẫn tới tài liệu đổi/trả hiện hành |
| 13 | **Báo cáo & Thống kê** | [api-analytics.md](./api-analytics.md) | Doanh thu, top sản phẩm gộp mọi SKU (bán chạy/bán chậm), báo cáo xuất - nhập - tồn, tổng hợp (overview) |
| 14 | **Đánh giá sản phẩm** | [api-review.md](./api-review.md) | Danh sách & tổng quan đánh giá, viết / sửa / xóa đánh giá (khách đã nhận hàng), ẩn / hiện và phản hồi đánh giá |
| 15 | **Nhật ký hoạt động** | [api-audit.md](./api-audit.md) | FR-A1-01: thay đổi cùng transaction, bộ lọc, chi tiết, Export CSV theo quyền |
| 16 | **Thông báo** | [api-notification.md](./api-notification.md) | FR-N1-01..03, FR-34: email đơn/đổi trả, yêu thích và chuông theo quyền |
| 17 | **Bộ sưu tập theo mùa** | [api-collection.md](./api-collection.md) | Danh sách và chi tiết bộ sưu tập công khai, sản phẩm theo bộ sưu tập, quản trị OWNER/STAFF |
| 18 | **Chiến dịch giảm giá (Black Friday)** | [api-sale-campaign.md](./api-sale-campaign.md) | Giá khuyến mãi theo thời gian và số suất giới hạn, trang chiến dịch công khai, quản trị OWNER/STAFF, VAT đã bao gồm |
| 19 | **Quản trị hệ thống** | [api-system.md](./api-system.md) | Tình trạng máy chủ, sao lưu bất đồng bộ và khôi phục trong chế độ bảo trì (chỉ SYSTEM_ADMIN) |
| 20 | **Catalog làm giàu** | [api-catalog.md](./api-catalog.md) | Thuộc tính "AI gợi ý" theo từ điển cố định, nhập JSONL, bảng size và gợi ý size, bản dịch EN/JA có khóa và cờ cần xem lại |
| 21 | **Tìm hàng & Báo giá** | [api-sourcing.md](./api-sourcing.md) | Yêu cầu tìm hàng (Sourcing Request), vùng chọn Crop, Lookalike, luồng trao đổi, Báo giá (Quote) và đặt cọc Stripe |

---

## II. QUY CHUẨN KỸ THUẬT CHUNG

### 1. Base URL
- **Môi trường cục bộ (Local Development):** `http://localhost:8080`
- **Tiền tố phiên bản API:** `/api/v1`

### 2. Tiêu đề yêu cầu (HTTP Headers)
- Định dạng dữ liệu mặc định:
  ```http
  Content-Type: application/json
  Accept: application/json
  ```
- Với các endpoint cần xác thực (Tầng `OWNER`, `SYSTEM_ADMIN`, `STAFF`, `CUSTOMER`):
  ```http
  Authorization: Bearer <access_token>
  ```

### 3. Cấu trúc phản hồi chuẩn (`ApiResponse<T>`)

Mọi phản hồi từ máy chủ đều được chuẩn hóa theo định dạng JSON sau:

#### Phản hồi thành công (Đơn bản ghi / Thao tác thành công)
```json
{
  "success": true,
  "code": 200,
  "message": "Thao tác thành công",
  "result": { ... },
  "errors": null,
  "timestamp": "2026-10-25T15:30:00"
}
```

#### Phản hồi danh sách có phân trang (Pagination Table)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách thành công",
  "result": {
    "content": [ ... ],
    "pageNumber": 0,
    "pageSize": 10,
    "totalElements": 45,
    "totalPages": 5,
    "last": false
  },
  "errors": null,
  "timestamp": "2026-10-25T15:30:00"
}
```

#### Phản hồi lỗi kiểm tra dữ liệu (Error Validate Response)
```json
{
  "success": false,
  "code": 400,
  "message": "Dữ liệu yêu cầu không hợp lệ",
  "result": null,
  "errors": [
    {
      "field": "email",
      "message": "Email không đúng định dạng"
    }
  ],
  "timestamp": "2026-10-25T15:30:00"
}
```

### 4. Bảng mã lỗi hệ thống (`ErrorCode`)

| Mã HTTP | Error Code | Ý nghĩa |
| :---: | :--- | :--- |
| `200` | `OK` | Yêu cầu xử lý thành công |
| `201` | `CREATED` | Bản ghi mới đã được tạo thành công |
| `400` | `INVALID_REQUEST` / `*_ALREADY_EXISTS` | Dữ liệu đầu vào sai validation hoặc đã tồn tại |
| `401` | `UNAUTHORIZED` / `INVALID_TOKEN` | Token không hợp lệ, hết hạn hoặc chưa đăng nhập |
| `403` | `FORBIDDEN` / `ACCESS_DENIED` | Tài khoản không có đủ quyền thực hiện hành động |
| `404` | `RESOURCE_NOT_FOUND` / `*_NOT_FOUND` | Không tìm thấy tài nguyên theo ID hoặc điều kiện lọc |
| `405` | `METHOD_NOT_ALLOWED` | Phương thức HTTP không được hỗ trợ trên endpoint này |
| `409` | `DATA_CONFLICT` | Dữ liệu xung đột (trùng khóa, sai phiên bản) |
| `429` | `TOO_MANY_REQUESTS` | Gọi quá nhiều lần trong thời gian ngắn |
| `500` | `INTERNAL_SERVER_ERROR` | Lỗi nội bộ không xác định từ phía hệ thống |
| `503` | `*_UNAVAILABLE` / `*_NOT_CONFIGURED` | Dịch vụ phụ thuộc (AI, thanh toán, bản đồ, email) không khả dụng |

#### Mã lỗi nghiệp vụ (`ApiResponse.code`)

Các mã dưới đây độc lập với HTTP status (cột HTTP là status trả về):

| Mã | Error Code | HTTP | Ý nghĩa |
| :---: | :--- | :---: | :--- |
| `4101` - `4106` | `VOUCHER_*` | 400 / 404 / 409 | Voucher không tồn tại, tạm dừng, chưa bắt đầu, hết hạn, hết lượt hoặc không áp dụng |
| `4107` | `QUOTE_CHANGED` | 409 | Giá, giỏ hàng, voucher, điểm hoặc phí ship đã đổi sau khi báo giá |
| `4108` | `IDEMPOTENCY_CONFLICT` | 409 | Cùng khóa idempotency nhưng dữ liệu khác |
| `4109` | `CAMPAIGN_VERSION_CHANGED` | 409 | Chương trình khuyến mãi đã đổi phiên bản |
| `4201` - `4208` | `LOYALTY_*` / `INSUFFICIENT_POINTS` / `OPENING_ALREADY_RECORDED` | 409 | Lỗi chính sách, số dư và phiên bản tích điểm |
| `4301` - `4303` | `MAPS_*` | 503 / 429 | Bản đồ chưa bật, đang bận hoặc vượt giới hạn tốc độ |

### 5. Phân quyền theo vai trò

| Vai trò | Tên hiển thị | Phạm vi |
| :--- | :--- | :--- |
| `OWNER` | Chủ cửa hàng | Mọi quyền nghiệp vụ; tạo, sửa, xóa Vai trò và gán Vai trò cho nhân viên (`/api/v1/auth/roles/**`); ghi nhận số dư điểm ban đầu |
| `SYSTEM_ADMIN` | Quản trị hệ thống | Tài khoản đăng nhập và tầng tài khoản (`/api/v1/auth/accounts/**`), sao lưu/khôi phục và tình trạng hệ thống (`/api/v1/admin/system/**`), nhật ký hệ thống, đồng bộ AI. Không có quyền nghiệp vụ nào (đơn hàng, doanh thu, sản phẩm, kho, khách hàng, khuyến mãi) và không thể tự cấp |
| `STAFF` | Nhân viên | Hợp quyền của các Vai trò được `OWNER` gán. Không quản lý tài khoản đăng nhập và Vai trò |
| `CUSTOMER` | Khách hàng | Giỏ hàng, đặt hàng, thanh toán, hồ sơ và điểm của chính mình |

#### Bản đồ route quản trị (FE) và quyền cần có

Các đường dẫn cũ `/kenh-ban/**` chuyển hướng sang `/quan-tri/**` (xem `fe/next.config.ts`).

| Route FE | Quyền cần có | API chính |
| :--- | :--- | :--- |
| `/quan-tri` | Tài khoản nội bộ; từng khối theo `ORDER_VIEW`, `INVENTORY_VIEW`, `REPORT_VIEW` | `/api/v1/orders`, `/api/v1/inventory/**`, `/api/v1/analytics/**` |
| `/quan-tri/pos` (cũ `/kenh-ban/pos`) | `POS_USE` | `/api/v1/orders/pos/**` |
| `/quan-tri/don-hang` (cũ `/kenh-ban/don-hang`) | `ORDER_VIEW` | `/api/v1/orders` |
| `/quan-tri/doi-tra` | `RETURN_VIEW` | `/api/v1/returns/**` |
| `/quan-tri/khach-hang` | `CUSTOMER_VIEW` (tạo: `CUSTOMER_CREATE`) | `/api/v1/users/customers` |
| `/quan-tri/chien-dich-sale` | `PRODUCT_EDIT` | `/api/v1/admin/sale-campaigns/**` |
| `/quan-tri/khuyen-mai` (cũ `/kenh-ban/voucher`) | `PROMOTION_VIEW` | `/api/v1/khuyen-mai/**` |
| `/quan-tri/chinh-sach-diem` | `LOYALTY_POLICY_VIEW` (sửa: `LOYALTY_POLICY_MANAGE`) | `/api/v1/thanh-vien/chinh-sach/**` |
| `/quan-tri/san-pham`, `/danh-muc`, `/in-tem` | `PRODUCT_VIEW` | `/api/v1/admin/products/**`, `/api/v1/categories/**` |
| `/quan-tri/ton-kho` (cũ `/kenh-ban/ton-kho`) | `INVENTORY_VIEW` | `/api/v1/inventory/**` |
| `/quan-tri/phieu-nhap`, `/phieu-xuat` (cũ `/kenh-ban/nhap-kho`, `/chuyen-kho`) | `INVENTORY_VIEW` (tạo phiếu: `INVENTORY_RECEIPT_CREATE`) | `/api/v1/inventory/**` |
| `/quan-tri/kiem-ke` (cũ `/kenh-ban/kiem-ke`) | `INVENTORY_VIEW` | `/api/v1/inventory/stocktakes/**` |
| `/quan-tri/bao-cao` (cũ `/kenh-ban/bao-cao`) | `REPORT_VIEW`; xuất CSV cần thêm `DATA_EXPORT` | `/api/v1/analytics/**` |
| `/quan-tri/nhan-vien` | `EMPLOYEE_VIEW` (liên kết tài khoản: chỉ `OWNER`) | `/api/v1/users/employees/**` |
| `/quan-tri/tai-khoan-noi-bo` | Chỉ `SYSTEM_ADMIN` | `/api/v1/auth/accounts/**` |
| `/quan-tri/vai-tro` | `ROLE_MANAGE` (mặc định chỉ `OWNER`) | `/api/v1/auth/roles/**` |
| `/quan-tri/he-thong` | Chỉ `SYSTEM_ADMIN` | `/api/v1/admin/system/**` |
| `/quan-tri/nhat-ky` | `AUDIT_VIEW` hoặc `SYSTEM_ADMIN` (phạm vi riêng) | `/api/v1/admin/audit/**` |
| `/quan-tri/thung-rac` | Theo từng tab; tab tài khoản chỉ `SYSTEM_ADMIN` | `/api/v1/admin/trash/**` |

