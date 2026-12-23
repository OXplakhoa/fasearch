# TÀI LIỆU API: MODULE SOURCING (TÌM HÀNG & BÁO GIÁ)

Module `sourcing` quản lý vòng đời Yêu cầu tìm hàng (**Sourcing Request**), ảnh tham chiếu kèm vùng cắt (**Crop**), gợi ý sản phẩm đang bán còn hàng (**Lookalike**), luồng trao đổi (**Thread**) có tiết lưu email (tối đa 1 email / luồng / 10 phút / người nhận), Báo giá (**Quote**), và thanh toán Đặt cọc (**Deposit**) qua Stripe để tạo Đơn hàng (**Order**) với phần còn lại thu khi giao hàng (COD).

---

## 1. Tải ảnh & Đọc ảnh Sourcing

### 1.1. Tải ảnh lên
- **Endpoint:** `POST /api/v1/sourcing/images`
- **Quyền hạn:** `ROLE_CUSTOMER` hoặc `PERM_SOURCING_HANDLE` hoặc `PERM_QUOTE_APPROVE`
- **Content-Type:** `multipart/form-data` (`file` — ảnh PNG/JPG/JPEG, tối đa 5MB và 25 megapixel; tối đa 60 lần tải mỗi tài khoản mỗi giờ (HTTP 429))

#### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tải ảnh thành công",
  "result": {
    "imageUrl": "/api/v1/sourcing/images/3f0c8d1e-....jpg"
  },
  "timestamp": "2026-12-08T09:00:00"
}
```

### 1.2. Đọc ảnh Sourcing
- **Endpoint:** `GET /api/v1/sourcing/images/{fileName}`
- **Quyền hạn:** `ROLE_CUSTOMER`, `PERM_SOURCING_HANDLE`, `PERM_QUOTE_APPROVE`, hoặc `PERM_ORDER_VIEW`

---

## 2. API Khách hàng (`/api/v1/sourcing`)

### 2.1. Tạo Yêu cầu tìm hàng (Sourcing Request)
- **Endpoint:** `POST /api/v1/sourcing/requests`
- **Quyền hạn:** `ROLE_CUSTOMER` (khách vãng lai trả `401 UNAUTHENTICATED`)
- **Mô tả:** Miễn phí, tạo yêu cầu trạng thái `OPEN` (không tạo `Order`). Nếu có ảnh đầu tiên, hệ thống tự cắt theo `crop` (nếu có) và gọi AI search lấy danh sách Lookalike (chỉ sản phẩm `PUBLISHED + ACTIVE + còn tồn kho`).

#### Request Body
```json
{
  "description": "Áo khoác bomber da lộn màu nâu cổ bẻ",
  "sizeWish": "L",
  "colorWish": "Nâu",
  "budgetVnd": 1200000,
  "contactEmail": "khach@example.com",
  "contactPhone": "0901234567",
  "sourceProductId": null,
  "photos": [
    {
      "imageUrl": "/api/v1/sourcing/images/3f0c8d1e-....jpg",
      "crop": { "x": 0.1, "y": 0.12, "width": 0.65, "height": 0.72 }
    }
  ]
}
```

#### Response Thành công (HTTP 201 Created)
Trả về `SourcingRequestDetailRes` gồm thông tin yêu cầu, `photos`, `lookalikes`, `messages`, `quotes` (không bao gồm `DRAFT`), `linkedOrder`, và `depositPercentSetting`.

### 2.2. Danh sách yêu cầu của tôi
- **Endpoint:** `GET /api/v1/sourcing/requests?status=&page=0&size=10`
- **Quyền hạn:** `ROLE_CUSTOMER` (chỉ trả về các yêu cầu thuộc khách hàng đang đăng nhập)

### 2.3. Chi tiết yêu cầu của tôi
- **Endpoint:** `GET /api/v1/sourcing/requests/{id}`
- **Quyền hạn:** `ROLE_CUSTOMER` (yêu cầu thuộc khách hàng khác trả `403 FORBIDDEN`)

### 2.4. Gửi tin nhắn trong luồng trao đổi
- **Endpoint:** `POST /api/v1/sourcing/requests/{id}/messages`
- **Quyền hạn:** `ROLE_CUSTOMER` (chỉ chủ yêu cầu; trả `400` nếu yêu cầu đã `CLOSED`)
- **Mô tả:** Gửi text và/hoặc danh sách `imageUrls` (tối đa 5 ảnh). Kích hoạt email thông báo cho nhân viên xử lý (tiết lưu tối đa 1 email / luồng / 10 phút / người nhận).

### 2.5. Hủy yêu cầu tìm hàng
- **Endpoint:** `POST /api/v1/sourcing/requests/{id}/cancel`
- **Quyền hạn:** `ROLE_CUSTOMER` (chỉ khi `OPEN`, `QUOTED`, hoặc `EXPIRED`)

### 2.6. Chấp nhận Báo giá & Tạo phiên Stripe Đặt cọc
- **Endpoint:** `POST /api/v1/sourcing/requests/{id}/quotes/{quoteId}/accept`
- **Quyền hạn:** `ROLE_CUSTOMER`
- **Mô tả:** Chỉ chấp nhận được Báo giá `SENT` mới nhất chưa hết hạn (`expiresAt > now`). Tạo/tái sử dụng `PaymentAttempt` (`payment_purpose = SOURCING_DEPOSIT`) với số tiền bằng `depositAmountVnd` của Báo giá và gọi Stripe Checkout (`POST /api/v1/payments/stripe/...`). Không tạo `Order` ở bước này; `Order` chỉ được tạo khi webhook Stripe xác nhận thành công ([api-payment.md](./api-payment.md#7-stripe-webhook)). Nếu thanh toán thất bại hoặc bị hủy bỏ, Báo giá vẫn ở trạng thái `SENT` và có thể thử lại cho tới khi hết hạn.

#### Request Body (tùy chọn)
```json
{
  "idempotencyKey": "sourcing-deposit-quote-42"
}
```

#### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo phiên thanh toán đặt cọc thành công",
  "result": {
    "attemptId": 88,
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_..."
  },
  "timestamp": "2026-12-08T09:10:00"
}
```

### 2.7. Từ chối Báo giá
- **Endpoint:** `POST /api/v1/sourcing/requests/{id}/quotes/{quoteId}/decline`
- **Quyền hạn:** `ROLE_CUSTOMER` (chuyển Báo giá sang `DECLINED` và đưa yêu cầu về `OPEN`)

---

## 3. API Nhân viên & Chủ cửa hàng (`/api/v1/admin/sourcing`)

### 3.1. Danh sách & Chi tiết yêu cầu
- `GET /api/v1/admin/sourcing/requests?status=&keyword=&page=0&size=20` — `PERM_SOURCING_HANDLE` hoặc `PERM_QUOTE_APPROVE`
- `GET /api/v1/admin/sourcing/requests/{id}` — `PERM_SOURCING_HANDLE` hoặc `PERM_QUOTE_APPROVE` (kèm báo giá `DRAFT`, vùng `crop`, và `lookalikes`)

### 3.2. Trao đổi & Trạng thái yêu cầu
- `POST /api/v1/admin/sourcing/requests/{id}/messages` — `PERM_SOURCING_HANDLE` (gửi email thông báo cho khách với tiết lưu 10 phút)
- `POST /api/v1/admin/sourcing/requests/{id}/close` — `PERM_SOURCING_HANDLE` (đóng yêu cầu khi không tìm được hàng; chỉ `OPEN`/`QUOTED`/`EXPIRED`)
- `POST /api/v1/admin/sourcing/requests/{id}/mark-ordered` — `PERM_SOURCING_HANDLE` (chuyển `ACCEPTED` → `ORDERED`)

### 3.3. Soạn & Duyệt Báo giá (Quote)
- `POST /api/v1/admin/sourcing/requests/{id}/quotes` — `PERM_SOURCING_HANDLE` (tạo báo giá `DRAFT`; bắt buộc `supplierPhotos` >= 1, `priceVnd` nguyên VND từ 20.000 đến 999.999.999.999 (cọc tối thiểu 20.000đ, vượt khoảng này trả HTTP 400), `leadTimeDays` >= 1, `validityDays` mặc định 3)
- `PUT /api/v1/admin/sourcing/quotes/{quoteId}` — `PERM_SOURCING_HANDLE` (sửa báo giá `DRAFT`)
- `POST /api/v1/admin/sourcing/quotes/{quoteId}/approve` — `PERM_QUOTE_APPROVE`. Body bắt buộc `{ "draftRevision": <số> }` là `draftRevision` của báo giá mà người duyệt đã xem; nếu nháp đã bị sửa sau đó server trả HTTP 409 `DATA_CONFLICT` và không gửi. Báo giá cũ bị thay thế sẽ bị hủy các phiên Stripe đang mở (duyệt `DRAFT` → `SENT`, đặt các báo giá `SENT` cũ thành `SUPERSEDED`, tính `depositPercent`/`depositAmountVnd` theo cấu hình hiện hành, đặt `expiresAt = sentAt + validityDays`, chuyển yêu cầu sang `QUOTED`)

### 3.3b. Hoàn tiền đặt cọc không thể thành Đơn
- `GET /api/v1/admin/sourcing/requests/{id}/deposit-attempts` — `PERM_QUOTE_APPROVE` (các lần đặt cọc `REVIEW_REQUIRED`/`REFUNDED` của yêu cầu: `attemptId`, `quoteId`, `quoteVersion`, `status`, `amountVnd`, `refundStatus`)
- `POST /api/v1/admin/sourcing/deposit-attempts/{attemptId}/refund` — `PERM_QUOTE_APPROVE` (Owner có sẵn). Body tùy chọn `{ "reason": "..." }`. Hoàn đủ tiền cọc qua Stripe cho lần thanh toán `REVIEW_REQUIRED` (khách đã trả nhưng không tạo được Đơn, ví dụ báo giá bị thay thế/đóng trước khi webhook tới), chuyển lần thanh toán sang `REFUNDED`. Idempotent (gọi lại trả `REFUNDED`, Stripe đối soát theo khóa nên không hoàn hai lần) và được ghi nhật ký hoạt động `SOURCING_DEPOSIT_REFUND`.

### 3.4. Cấu hình tỷ lệ Đặt cọc
- `GET /api/v1/admin/sourcing/settings` — `PERM_SOURCING_HANDLE` hoặc `PERM_QUOTE_APPROVE` (`{ "depositPercent": 50 }`)
- `PUT /api/v1/admin/sourcing/settings` — **Chỉ `OWNER`** (`{ "depositPercent": 1..100 }`)
