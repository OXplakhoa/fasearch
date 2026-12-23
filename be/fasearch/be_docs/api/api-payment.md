# TÀI LIỆU API: MODULE PAYMENT (THANH TOÁN & HÓA ĐƠN)

Module `payment` xử lý tính tiền tổng thể hóa đơn (kết hợp khuyến mãi, điểm thưởng), tiếp nhận thanh toán tiền mặt tại quầy / khi nhận hàng, thanh toán trực tuyến qua cổng Stripe (test) và VNPAY (sandbox) và xuất hóa đơn bán lẻ.

Các ví dụ `ApiResponse` bỏ qua các trường envelope có giá trị `null` (bao gồm `errors`). Các thông báo lỗi dưới đây là thông báo mặc định trong `ErrorCode.java`; service có thể thay bằng thông báo cụ thể khi ném lỗi.

---

## 1. Tính toán giá trị thanh toán (FR-42)

- **Endpoint:** `POST /api/v1/payments/calculate`
- **Quyền hạn:** `CUSTOMER` hoặc authority `PERM_POS_USE` hoặc `PERM_ORDER_COLLECT_CASH`; khách chỉ tính đơn của mình, nhân viên cần `POS_USE` cho đơn POS và `ORDER_COLLECT_CASH` cho đơn khác
- Tài khoản vận hành demo nhận HTTP 403 `DEMO_READ_ONLY` khi tính tiền cho đơn có khách hàng liên kết. Máy chủ kiểm tra trước khi tính ưu đãi hoặc kiểm tra số điểm yêu cầu. Đơn khách lẻ vẫn có thể tính tiền.
- Nháp POS quá bảy ngày trả HTTP 409 `DATA_CONFLICT` sau khi kiểm tra quyền theo kênh.
- **Mô tả:** Xem trước số tiền thực trả của đơn hàng sau voucher, điểm và phí vận chuyển kèm VAT (`taxVat`: phần VAT 10% đã nằm trong `finalAmount`, không cộng thêm). Chỉ để hiển thị: không sửa đơn, không giữ điểm/voucher.

### Request Body
```json
{
  "orderId": 1001,
  "voucherCode": "FASEARCH10",
  "redeemedPoints": 2
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `orderId` | Long | Có | ID đơn hàng |
| `voucherCode` | String | Không | Mã giảm giá |
| `redeemedPoints` | BigDecimal (Number) | Không | Số điểm muốn dùng (`>= 0`, số nguyên) |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Tính toán hóa đơn thành công",
  "result": {
    "subTotal": 630000.00,
    "redeemedPoints": 2,
    "voucherDiscount": 63000.00,
    "tierName": null,
    "tierDiscountPercent": null,
    "tierDiscount": 0,
    "tierShippingDiscount": 0,
    "pointDiscount": 2000.00,
    "shippingFee": 30000.00,
    "taxVat": 54091.00,
    "finalAmount": 595000.00
  },
  "timestamp": "2026-10-31T12:00:00"
}
```

`tierName`, `tierDiscountPercent`, `tierDiscount` và `tierShippingDiscount` lấy từ snapshot đơn. Nháp POS tính giá sale hiện tại với tỷ lệ giảm đã lưu. `finalAmount` là tiền hàng trừ giảm hạng, voucher và điểm, cộng phí giao hàng thực thu. Hóa đơn POS trả các trường snapshot tương ứng.

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** Dữ liệu yêu cầu không hợp lệ.
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 FORBIDDEN`:** Bạn không có quyền truy cập.
- **`403 ACCESS_DENIED`:** Bạn không có quyền truy cập tài nguyên này.
- HTTP 403 `DEMO_READ_ONLY` (4601) khi tài khoản vận hành demo tính tiền cho đơn có khách hàng liên kết.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`4107 QUOTE_CHANGED`:** Báo giá giỏ hàng đã thay đổi. Tải lại và xác nhận.

---

## 2. Danh sách phương thức thanh toán hỗ trợ (FR-43)

- **Endpoint:** `GET /api/v1/payments/methods`
- **Quyền hạn:** `PUBLIC`
- **Mô tả:** Trả các phương thức thanh toán đang `ACTIVE` trong CSDL.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách phương thức thanh toán thành công",
  "result": [
    {
      "id": 1,
      "methodCode": "CASH",
      "methodName": "Tiền mặt tại quầy",
      "status": "ACTIVE",
      "note": null
    },
    {
      "id": 2,
      "methodCode": "BANK_TRANSFER",
      "methodName": "Chuyển khoản qua số tài khoản ngân hàng",
      "status": "ACTIVE",
      "note": null
    }
  ],
  "timestamp": "2026-10-25T15:30:00"
}
```

- `methodCode`: `CASH`, `BANK_TRANSFER`, `E_WALLET`, `VNPAY_QR`, `MOMO`, `STRIPE`. Phương thức xuất hiện trong danh sách chưa chắc đã có cổng thanh toán tương ứng.

---

## 3. Thực hiện thanh toán & Xuất hóa đơn (FR-43)

- **Endpoint:** `POST /api/v1/payments/process`
- **Quyền hạn:** `PERM_POS_USE` cho đơn POS hoặc `PERM_ORDER_COLLECT_CASH` cho đơn COD online.
- **Mô tả:** Thu tiền mặt và lập hóa đơn `hoa_don`, kiểm tra kênh / người gọi / trạng thái / chế độ thanh toán dưới khóa dòng đơn, cùng khóa ghi nhận hóa đơn. Nháp POS còn hiệu lực được trừ tồn kho và chuyển `COMPLETED`. Nháp quá bảy ngày trả HTTP 409 `DATA_CONFLICT`. Phát lại lần thu tiền thành công vẫn trả hóa đơn; đơn online chỉ thu được khi đang `SHIPPING` (thu COD, không đổi trạng thái đơn), có chế độ `COD` hoặc chưa có chế độ (đơn cũ) và chưa có payment attempt. Đơn `STRIPE` / `VNPAY`, đơn đã có payment attempt, hoặc đơn ở trạng thái khác trả `400 INVALID_REQUEST` "Phương thức thu tiền không phù hợp với đơn." / "Đơn hàng không ở trạng thái có thể thanh toán." Đơn POS cần `PERM_POS_USE`, đơn online cần `PERM_ORDER_COLLECT_CASH`; khách hàng bị từ chối. Trường ưu đãi (`voucherCode`, `redeemedPoints`, `quoteFingerprint`) chỉ nhận cho đơn POS. Đơn tổng tiền 0 cần `amountPaid = 0` và lập hóa đơn `CASH` không có dòng thanh toán. Chỉ nhận `CASH`; phương thức khác phải đi qua cổng thanh toán (mục 4 - 10). Gửi lại request POS y hệt trả lại hóa đơn cũ với HTTP 200. Với đơn POS DRAFT, giá dòng hàng được tính lại theo chiến dịch khuyến mãi đang diễn ra và số suất được trừ nguyên tử cùng giao dịch thu tiền; giá/suất đã đổi so với `quoteFingerprint` trả HTTP 409 `QUOTE_CHANGED` (4107), không lập hóa đơn và không trừ kho ([api-sale-campaign.md](./api-sale-campaign.md)).

### Request Body
```json
{
  "intent": "POS",
  "orderId": 1001,
  "paymentMethodCode": "CASH",
  "amountPaid": 600000.00,
  "note": "Khách đưa 600.000đ",
  "voucherCode": "SAVE10",
  "redeemedPoints": 2,
  "quoteFingerprint": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `intent` | String | Không | `POS` hoặc `ONLINE_COD`; nếu gửi phải khớp kênh của đơn (`POS` ↔ đơn `POS-...`), lệch trả `400 INVALID_REQUEST`. BFF luôn gửi `POS` cho quầy và `ONLINE_COD` cho thu COD |
| `orderId` | Long | Có | ID đơn hàng |
| `paymentMethodCode` | String | Có | Mã phương thức (`CASH`) |
| `amountPaid` | BigDecimal (Number) | Có | Số tiền khách đưa (`>= 0`) |
| `note` | String | Không | Ghi chú |
| `voucherCode` | String | Không | Chỉ đơn POS (`POS-...`), tối đa 50 ký tự |
| `redeemedPoints` | BigDecimal (Number) | Không | Chỉ đơn POS, số nguyên `>= 0` |
| `quoteFingerprint` | String | Có với nháp POS | Chuỗi 64 ký tự hex viết thường. Sao chép đúng giá trị từ `POST /api/v1/orders/pos/{orderId}/quote` của đơn đang thu tiền. Ví dụ chỉ minh họa định dạng. |

Gửi `quoteFingerprint` cho lần thu tiền đầu tiên của mọi nháp POS. Khi gửi lại yêu cầu cho đơn POS `COMPLETED` có hóa đơn `PAID` và đã lưu fingerprint, có thể bỏ trường này nếu lần thu tiền không dùng voucher hoặc điểm. Gửi lại cùng số tiền mặt và ghi chú để nhận hóa đơn cũ với HTTP 200. Nếu lần thu tiền dùng voucher hoặc điểm, gửi lại đúng các giá trị ưu đãi và fingerprint ban đầu.

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Thanh toán và xuất hóa đơn thành công",
  "result": {
    "invoiceId": 801,
    "invoiceCode": "HD-20261031-001",
    "orderId": 1001,
    "orderCode": "POS-20261031-001",
    "totalActualPaid": 595000.00,
    "vatAmount": 54091.00,
    "cashReceived": 600000.00,
    "cashChange": 5000.00,
    "paymentStatus": "PAID",
    "paymentMethod": "CASH",
    "redeemedPoints": 2,
    "pointsDiscount": 2000.00,
    "loyaltyPolicyId": 7,
    "loyaltyPolicyVersion": 2,
    "redeemCurrencyPerPointSnapshot": 1000.00,
    "earnedPoints": 5,
    "note": "Khách đưa 600.000đ",
    "issuedAt": "2026-10-31T12:05:00"
  },
  "timestamp": "2026-10-31T12:05:00"
}
```

- Các trường điểm (`redeemedPoints` ... `earnedPoints`) là `null` với đơn không có snapshot loyalty. `totalActualPaid` là cơ sở tích điểm / xét hạng, không phải `cashReceived`.

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** Dữ liệu yêu cầu không hợp lệ. Nháp POS thiếu token hoặc token chỉ có khoảng trắng trả "Cần báo giá mới để thu tiền đơn POS."
- **`400 ORDER_ALREADY_PAID`:** Đơn hàng đã thanh toán.
- **`400 PAYMENT_AMOUNT_INSUFFICIENT`:** Số tiền thanh toán không đủ để trả tổng hóa đơn.
- **`400 INSUFFICIENT_STOCK`:** Không đủ tồn kho cho SKU đã chọn.
- **`400 CART_EMPTY`:** Giỏ hàng đang trống.
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 FORBIDDEN`:** Bạn không có quyền truy cập.
- **`403 ACCESS_DENIED`:** Bạn không có quyền truy cập tài nguyên này.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`404 PAYMENT_METHOD_NOT_FOUND`:** Không tìm thấy phương thức thanh toán.
- **`404 INVENTORY_NOT_FOUND`:** Không tìm thấy bản ghi kho.
- **HTTP 409 `QUOTE_CHANGED` (4107):** Báo giá đã thay đổi hoặc đã hết suất khi thu tiền. Lấy báo giá mới trước khi thử lại. Giao dịch hoàn tác thay đổi tồn kho, đơn và ưu đãi.
- **`4108 IDEMPOTENCY_CONFLICT`:** Khóa đặt hàng đã được dùng với dữ liệu khác.
- **`4105 VOUCHER_EXHAUSTED`:** Voucher đã hết lượt sử dụng.
- **`4202 LOYALTY_POLICY_UNAVAILABLE`:** Chưa cấu hình chính sách điểm.
- **`4203 LOYALTY_POLICY_DISABLED`:** Chính sách đổi điểm đang tắt.
- **`4204 INSUFFICIENT_POINTS`:** Số điểm yêu cầu vượt quá mức cho phép hiện tại.
- **`4208 LOYALTY_STATE_CONFLICT`:** Trạng thái điểm đã thay đổi. Tải lại và thử lại.
- **`500 INTERNAL_SERVER_ERROR`:** Đã xảy ra lỗi. Vui lòng thử lại sau.

---

## 4. Tạo Payment Attempt

- **Endpoint:** `POST /api/v1/payments/attempts`
- **Quyền hạn:** `CUSTOMER` (chỉ đơn của mình)
- **Mô tả:** Tạo lượt thanh toán trực tuyến cho đơn. Số tiền lấy từ đơn hàng. Cùng `idempotencyKey` trả lại lượt cũ (xem mục 11). Đơn POS và mọi đơn ở trạng thái `DRAFT` (`OrderStatus.DRAFT` / `POS-...`), kể cả nháp có gắn khách hàng, trả HTTP 400 `INVALID_REQUEST` cho cả hai cổng `VNPAY` và `STRIPE`.

### Request Body
```json
{
  "orderId": 1001,
  "provider": "STRIPE",
  "idempotencyKey": "pay-order-1001-STRIPE"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `orderId` | Long | Có | ID đơn hàng |
| `provider` | String | Có | `STRIPE`, `VNPAY` |
| `idempotencyKey` | String | Có | Khóa cố định cho mỗi đơn/cổng, tối đa 100 ký tự |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo payment attempt thành công",
  "result": {
    "id": 21,
    "orderId": 1001,
    "provider": "STRIPE",
    "status": "CREATED",
    "amount": 595000.00,
    "currency": "VND",
    "providerReference": "SKELETON-3f0c...",
    "checkoutUrl": null,
    "createdAt": "2026-11-05T09:00:00",
    "expiresAt": null
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

- `status`: `CREATED`, `PENDING`, `SETTLEMENT_PENDING`, `SETTLED`, `FAILED`, `CANCELLED`, `EXPIRED`, `REVIEW_REQUIRED`.

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** Dữ liệu yêu cầu không hợp lệ.
- **`400 ORDER_ALREADY_PAID`:** Đơn hàng đã thanh toán.
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 FORBIDDEN`:** Bạn không có quyền truy cập.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`409 DATA_CONFLICT`:** Dữ liệu bị xung đột.

---

## 5. Xem Payment Attempt

- **Endpoint:** `GET /api/v1/payments/attempts/{id}`
- **Quyền hạn:** `CUSTOMER` (chỉ lượt thanh toán của mình)
- **Mô tả:** Xem trạng thái một lượt thanh toán, cùng dạng `result` như mục 4. Với lượt đặt cọc tìm hàng (`purpose = "SOURCING_DEPOSIT"`), `orderId` là `null` cho tới khi webhook Stripe xác nhận thành công và tạo đơn hàng; khi đó `orderId` mang ID đơn vừa tạo và kèm `sourcingQuoteId`, `sourcingRequestId`, `sourcingRequestCode`.

### Request Parameters

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID payment attempt trong đường dẫn |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy payment attempt thành công",
  "result": {
    "id": 21,
    "orderId": 1001,
    "provider": "STRIPE",
    "status": "PENDING",
    "amount": 595000.00,
    "currency": "VND",
    "providerReference": "cs_test_a1B2c3...",
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_a1B2c3...",
    "createdAt": "2026-11-05T09:00:00",
    "expiresAt": null
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

### Response Lỗi thường gặp
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 FORBIDDEN`:** Bạn không có quyền truy cập.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`404 RESOURCE_NOT_FOUND`:** Không tìm thấy tài nguyên.

Khi không tìm thấy attempt, service ghi đè thông báo thành `Không tìm thấy lần thanh toán.`

---

## 6. Tạo phiên Stripe Checkout (test mode)

- **Endpoint:** `POST /api/v1/payments/stripe/checkout`
- **Quyền hạn:** `CUSTOMER`
- **Mô tả:** Tạo (hoặc lấy lại) lượt thanh toán Stripe và phiên Hosted Checkout. Chỉ nhận khóa `sk_test_`; số tiền lấy từ đơn hàng.

### Request Body
```json
{
  "orderId": 1001,
  "idempotencyKey": "pay-order-1001-STRIPE"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `orderId` | Long | Có | ID đơn hàng |
| `idempotencyKey` | String | Có | Khóa cố định cho mỗi đơn, tối đa 100 ký tự |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo Stripe Checkout thành công",
  "result": {
    "attemptId": 21,
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_a1B2c3..."
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

- Lượt đang mở trả lại `checkoutUrl` đã lưu với message `Stripe Checkout đã tồn tại`.

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** Dữ liệu yêu cầu không hợp lệ, đơn POS hoặc đơn ở trạng thái DRAFT.
- **`400 ORDER_ALREADY_PAID`:** Đơn hàng đã thanh toán.
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 FORBIDDEN`:** Bạn không có quyền truy cập.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`409 DATA_CONFLICT`:** Dữ liệu bị xung đột.
- **`404 RESOURCE_NOT_FOUND`:** Không tìm thấy tài nguyên.
- **`400 PAYMENT_PROVIDER_REJECTED`:** Nhà cung cấp thanh toán đã từ chối yêu cầu.
- **`503 PAYMENT_PROVIDER_NOT_CONFIGURED`:** Nhà cung cấp thanh toán chưa được cấu hình.
- **`503 PAYMENT_PROVIDER_UNAVAILABLE`:** Nhà cung cấp thanh toán hiện không khả dụng.

---

## 7. Stripe Webhook

- **Endpoint:** `POST /api/v1/payments/stripe/webhook`
- **Quyền hạn:** `PUBLIC` (Server-to-Server từ Stripe, xác thực bằng header `Stripe-Signature`)
- Trong thời gian khôi phục cơ sở dữ liệu, endpoint trả `503 RESTORE_MAINTENANCE` với `Retry-After: 10`. [Quy trình khôi phục](api-system.md#3-khôi-phục), [Stripe webhook retries](https://docs.stripe.com/webhooks#automatic-retries).
- **Mô tả:** Nhận sự kiện Stripe đã ký (HMAC-SHA256, lệch giờ tối đa 300 giây). Chỉ xử lý `checkout.session.completed` (khi `payment_status = paid`), `async_payment_succeeded`, `async_payment_failed`, `expired`; kiểm tra khớp số tiền / tiền tệ. `PAID` chỉ được ghi nhận từ sự kiện đã xác thực này, không từ trang redirect. Với lượt `purpose = SOURCING_DEPOSIT` ([api-sourcing.md](./api-sourcing.md)), webhook thành công sẽ chuyển Sourcing Request + Quote sang `ACCEPTED` và tạo một `Order` (`CONFIRMED`, đã ghi nhận tiền cọc Stripe và phần còn lại thu COD khi giao hàng); xử lý webhook lặp lại theo nguyên tắc idempotent, không tạo đơn trùng.

### Request Body
Payload sự kiện Stripe nguyên bản (raw JSON), bắt buộc. Header `Stripe-Signature` kiểu String không bắt buộc ở binding nhưng cần hợp lệ để xác thực.

### Response Thành công (HTTP 200 OK)
```json
{
  "received": true
}
```

- Loại sự kiện không xử lý trả `{ "received": true, "ignored": true }`. Response không bọc `ApiResponse`.

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** Dữ liệu yêu cầu không hợp lệ.
- **`404 RESOURCE_NOT_FOUND`:** Không tìm thấy tài nguyên.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`409 DATA_CONFLICT`:** Dữ liệu bị xung đột.
- **`503 PAYMENT_PROVIDER_NOT_CONFIGURED`:** Nhà cung cấp thanh toán chưa được cấu hình.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`500 INTERNAL_SERVER_ERROR`:** Đã xảy ra lỗi. Vui lòng thử lại sau.
- **`4208 LOYALTY_STATE_CONFLICT`:** Trạng thái điểm đã thay đổi. Tải lại và thử lại.

Ví dụ thông báo ghi đè: `Chữ ký Stripe không hợp lệ.`, `Sự kiện Stripe chưa đầy đủ.`, `Sự kiện Stripe không đúng định dạng.`, `Số tiền hoặc tiền tệ từ nhà cung cấp không khớp.`, `Dữ liệu sự kiện từ nhà cung cấp đã thay đổi.`

---

## 8. Tạo URL thanh toán VNPAY (sandbox)

- **Endpoint:** `POST /api/v1/payments/vnpay/checkout`
- **Quyền hạn:** `CUSTOMER`
- **Mô tả:** Tạo (hoặc lấy lại) lượt thanh toán VNPAY và URL thanh toán đã ký HMAC-SHA512. Số tiền × 100 (VND nguyên); `vnp_TxnRef` = `VNPAY{attemptId}{yyyyMMddHHmmss}`, mỗi lượt mới có TxnRef mới.

### Request Body
```json
{
  "orderId": 1001,
  "idempotencyKey": "pay-order-1001-VNPAY"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `orderId` | Long | Có | ID đơn hàng |
| `idempotencyKey` | String | Có | Khóa cố định cho mỗi đơn, tối đa 100 ký tự |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo VNPAY checkout thành công",
  "result": {
    "attemptId": 22,
    "checkoutUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_Amount=59500000&vnp_TxnRef=VNPAY2220261105090000&..."
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

- Lượt đang mở trả lại `checkoutUrl` đã lưu với message `VNPAY checkout đã tồn tại`.

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** Dữ liệu yêu cầu không hợp lệ, đơn POS hoặc đơn ở trạng thái DRAFT.
- **`400 ORDER_ALREADY_PAID`:** Đơn hàng đã thanh toán.
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 FORBIDDEN`:** Bạn không có quyền truy cập.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`404 CUSTOMER_NOT_FOUND`:** Không tìm thấy khách hàng.
- **`409 DATA_CONFLICT`:** Dữ liệu bị xung đột.
- **`404 RESOURCE_NOT_FOUND`:** Không tìm thấy tài nguyên.
- **`503 PAYMENT_PROVIDER_NOT_CONFIGURED`:** Nhà cung cấp thanh toán chưa được cấu hình.

---

## 9. Kết quả trả về từ VNPAY (Return URL)

- **Endpoint:** `GET /api/v1/payments/vnpay/return`
- **Quyền hạn:** `PUBLIC` (trình duyệt khách quay về từ VNPAY, kèm các tham số `vnp_*`)
- **Mô tả:** Chỉ kiểm tra chữ ký để hiển thị kết quả cho khách, **không** ghi nhận thanh toán.

### Request Parameters

Toàn bộ query, kể cả các tham số `vnp_*` khác, được nhận dưới dạng `Map<String, String>`; không có tham số riêng nào được khai báo bắt buộc ở controller.

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `vnp_SecureHash` | String | Không | Chữ ký để kiểm tra tính hợp lệ |
| `vnp_ResponseCode` | String | Không | Mã kết quả |
| `vnp_TransactionStatus` | String | Không | Trạng thái giao dịch |
| `vnp_TxnRef` | String | Không | Mã tham chiếu giao dịch |

### Response Thành công (HTTP 200 OK)
```json
{
  "valid": true,
  "displayOnly": true,
  "responseCode": "00",
  "transactionStatus": "00",
  "txnRef": "VNPAY2220261105090000"
}
```

- Response không bọc `ApiResponse`; `valid = false` khi sai chữ ký.

---

## 10. Xử lý IPN từ VNPAY

- **Endpoint:** `GET /api/v1/payments/vnpay/ipn`
- **Quyền hạn:** `PUBLIC` (Server-to-Server từ VNPAY, xác thực `vnp_SecureHash` HMAC-SHA512 và `vnp_TmnCode`)
- Trong thời gian khôi phục cơ sở dữ liệu, endpoint trả HTTP `200` với `RspCode: "99"` để VNPay gửi lại. [Quy trình khôi phục](api-system.md#3-khôi-phục), [VNPay IPN](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).
- **Mô tả:** Nhận kết quả giao dịch, kiểm tra chữ ký / merchant / số tiền, rồi ghi nhận thanh toán. Thành công khi `vnp_ResponseCode` và `vnp_TransactionStatus` đều `00`; sự kiện chống trùng theo `{txnRef}:{vnp_TransactionNo}` (nếu thiếu transaction number thì dùng `vnp_ResponseCode`).

### Request Parameters

Toàn bộ query, kể cả các tham số `vnp_*` khác, được nhận dưới dạng `Map<String, String>`; không có tham số riêng nào được khai báo bắt buộc ở controller.

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `vnp_SecureHash` | String | Không | Chữ ký để kiểm tra tính hợp lệ |
| `vnp_ResponseCode` | String | Không | Mã kết quả |
| `vnp_TransactionStatus` | String | Không | Trạng thái giao dịch |
| `vnp_TxnRef` | String | Không | Mã tham chiếu giao dịch |
| `vnp_TmnCode` | String | Không | Mã merchant; phải khớp cấu hình |
| `vnp_Amount` | String | Không | Số tiền nguyên nhân 100 |
| `vnp_CurrCode` | String | Không | Tiền tệ; phải là `VND` |
| `vnp_TransactionNo` | String | Không | Mã giao dịch, dùng tạo event ID; nếu thiếu dùng `vnp_ResponseCode` |

### Response Thành công (HTTP 200 OK)
```json
{
  "RspCode": "00",
  "Message": "Confirm Success"
}
```

### Response Lỗi thường gặp
Các nhánh kiểm tra sau trả HTTP 200, `RspCode` cho biết kết quả:
- **`97`:** Sai chữ ký.
- **`99`:** Sai merchant (`vnp_TmnCode`).
- **`01`:** Không tìm thấy giao dịch theo `vnp_TxnRef`.
- **`04`:** Sai số tiền hoặc tiền tệ.

Sau khi vượt các kiểm tra trên, xử lý sự kiện vẫn có thể ném lỗi `400 INVALID_REQUEST` — Dữ liệu yêu cầu không hợp lệ.; `404 RESOURCE_NOT_FOUND` — Không tìm thấy tài nguyên.; `404 ORDER_NOT_FOUND` — Không tìm thấy đơn hàng.; `404 CUSTOMER_NOT_FOUND` — Không tìm thấy khách hàng.; `409 DATA_CONFLICT` — Dữ liệu bị xung đột.; `4208 LOYALTY_STATE_CONFLICT` — Trạng thái điểm đã thay đổi. Tải lại và thử lại.; `503 PAYMENT_PROVIDER_NOT_CONFIGURED` — Nhà cung cấp thanh toán chưa được cấu hình.; hoặc `500 INTERNAL_SERVER_ERROR` — Đã xảy ra lỗi. Vui lòng thử lại sau.

---

## 11. Quy tắc thanh toán lại (Re-pay)

FE gửi một `idempotencyKey` cố định cho mỗi đơn / cổng; server xét lượt mới nhất của khóa đó (áp dụng cho mục 4, 6 và 8). Server lưu khóa theo phạm vi `<customerId>:<mục đích>:<khóa>` nên khách khác không thể chiếm hoặc dò khóa của khách này; lượt tạo trước khi có phạm vi vẫn được nhận ra trên chính đơn của khách. Phiên Stripe đặt cọc tìm hàng có `expires_at` = min(hạn báo giá, 24 giờ) và bị hủy khi báo giá bị thay thế, từ chối, hết hạn hoặc đóng.

| Lượt mới nhất | Kết quả khi gửi lại cùng khóa |
| :--- | :--- |
| Chưa có | Tạo lượt `CREATED` mới |
| `CREATED`, `PENDING`, `SETTLEMENT_PENDING` | Trả lại đúng lượt đó (cùng `checkoutUrl`) |
| `SETTLED`, `REVIEW_REQUIRED` | Trả lại lượt đó; endpoint checkout tạo phiên nếu lượt chưa có `checkoutUrl` |
| `FAILED`, `CANCELLED`, `EXPIRED` | Nếu chưa có hóa đơn, tạo lượt mới với khóa nội bộ `<khóa rút ngắn>~r<n>` và phiên Stripe / `TxnRef` VNPAY mới |

- Khi thử lại lượt đã kết thúc, đơn đã có hóa đơn → `400 ORDER_ALREADY_PAID`; khóa cùng provider thuộc đơn khác → `409 DATA_CONFLICT`. Kiểm tra khả năng thanh toán của đơn chạy trước khi tìm lượt cũ. Response không đổi, khóa nội bộ không lộ ra ngoài.
- Thanh toán muộn sau khi lượt `CANCELLED` / `EXPIRED` chuyển sang `REVIEW_REQUIRED`, không tự hoàn tiền hay xử lý đơn.

---

## 12. Đối soát thu tiền mặt đơn cũ

- **Endpoint:** `POST /api/v1/payments/reconcile`
- **Quyền hạn:** `hasAuthority('PERM_ORDER_COLLECT_CASH')` (không dành cho khách hàng, tài khoản demo bị chặn ghi)
- **Mô tả:** Ghi nhận một lần hóa đơn tiền mặt cho đơn online cũ đã `COMPLETED` nhưng không có hóa đơn (ngoại lệ lịch sử). Chỉ đơn không phải POS, không có hóa đơn, không có chế độ thanh toán (đơn tạo trước V41), không có payment attempt, tổng tiền đã ghi nhận và `amountPaid` bằng đúng `totalAmount`. Hành động không đổi trạng thái đơn, không trừ kho và không ghi lại điểm: voucher / điểm của đơn phải đã được tiêu thụ. Hóa đơn mang ghi chú `[RECONCILED_CASH] <người thực hiện>: <chứng từ>`. Hệ thống không tự đối soát đơn nào; mỗi đơn phải do nhân viên có quyền chọn và nhập chứng từ.

### Request Body
```json
{
  "orderId": 1001,
  "amountPaid": 380000.00,
  "evidence": "Phiếu thu quầy ngày 2026-10-20, kế toán xác nhận"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `orderId` | Long | Có | ID đơn hàng (số dương) |
| `amountPaid` | BigDecimal (Number) | Có | Phải bằng `totalAmount` của đơn; `>= 0`, tối đa 13 chữ số nguyên, 2 chữ số thập phân |
| `evidence` | String | Có | Chứng từ đối soát, 1 - 500 ký tự |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Đã đối soát thanh toán.",
  "result": {
    "invoiceId": 802,
    "invoiceCode": "HD-20261128-001",
    "orderId": 1001,
    "orderCode": "DH-20261020-001",
    "totalActualPaid": 380000.00,
    "vatAmount": 34545.00,
    "cashReceived": 380000.00,
    "cashChange": 0.00,
    "paymentStatus": "PAID",
    "paymentMethod": "CASH",
    "note": "[RECONCILED_CASH] manager01: Phiếu thu quầy ngày 2026-10-20, kế toán xác nhận",
    "issuedAt": "2026-11-28T10:00:00"
  },
  "timestamp": "2026-11-28T10:00:00"
}
```

### Response Lỗi thường gặp
- **`400 INVALID_REQUEST`:** "Đơn không đủ điều kiện đối soát tiền mặt." — đơn chưa `COMPLETED`, đã có hóa đơn, có chế độ thanh toán, là đơn POS, có payment attempt hoặc `amountPaid` khác `totalAmount`; thiếu chứng từ.
- **`401 UNAUTHENTICATED`:** Bạn cần đăng nhập để truy cập tài nguyên này.
- **`403 ACCESS_DENIED`:** Bạn không có quyền truy cập tài nguyên này.
- **`404 ORDER_NOT_FOUND`:** Không tìm thấy đơn hàng.
- **`404 PAYMENT_METHOD_NOT_FOUND`:** Không tìm thấy phương thức thanh toán.
- **`500 INTERNAL_SERVER_ERROR`:** Đã xảy ra lỗi. Vui lòng thử lại sau.
