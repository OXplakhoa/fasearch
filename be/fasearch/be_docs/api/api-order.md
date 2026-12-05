# TÀI LIỆU API: MODULE ORDER & CART (ĐƠN HÀNG & GIỎ HÀNG)

Module `order` và `cart` xử lý toàn bộ quy trình mua hàng đa kênh (Omnichannel): thêm hàng vào giỏ, báo giá ưu đãi, đặt hàng trực tuyến, đơn tạm lưu tại quầy POS và theo dõi luồng trạng thái đơn hàng. Phí vận chuyển xem [api-shipping.md](./api-shipping.md).

> **Chế độ demo (`is_demo = true`):** Thao tác ghi giỏ hàng và đơn hàng trả HTTP 403 `DEMO_READ_ONLY`. Giỏ hàng demo trên máy chủ luôn rỗng; báo giá giỏ hàng và tính phí vận chuyển chấp nhận `demoItems` từ trình duyệt (nếu không gửi `demoItems`, báo giá giỏ trả HTTP 400 `CART_EMPTY`). Tài khoản demo vẫn được tính phí vận chuyển và báo giá nháp POS không gắn khách hàng theo quyền. Khi `demo_manager` xem đơn của khách khác, hệ thống che thông tin cá nhân và địa chỉ giao hàng. [Chế độ chỉ xem cho tài khoản demo](./api-auth.md#19-chế-độ-chỉ-xem-cho-tài-khoản-demo-demo_read_only)

---

## 1. Xem giỏ hàng hiện tại (FR-35A)

- **Endpoint:** `GET /api/v1/cart`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Lấy giỏ hàng của khách hàng đang đăng nhập (tự tạo giỏ rỗng nếu chưa có).
- **Phản hồi demo:** `items: []`, `totalItems: 0` và `subTotal: 0`. `cartId` trong phản hồi demo là mã khách hàng dùng làm khóa hiển thị. Request demo không tạo giỏ hàng.
- **Giá khuyến mãi:** Khi sản phẩm nằm trong chiến dịch đang diễn ra và còn đủ suất, `unitPrice` gồm giá giảm và phụ thu biến thể. `originalUnitPrice` là giá thường có phụ thu. `saleEndsAt` là thời điểm kết thúc ở dạng ISO 8601. Ngoài thời gian khuyến mãi, `unitPrice` là giá thường và hai trường bổ sung không có giá trị. [Quy tắc giá chiến dịch](./api-sale-campaign.md)

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy thông tin giỏ hàng thành công",
  "result": {
    "cartId": 1,
    "totalItems": 2,
    "subTotal": 350000.0,
    "items": [
      {
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "imageUrl": "/api/v1/products/images/a1b2c3.jpg",
        "unitPrice": 350000.0,
        "quantity": 1,
        "totalPrice": 350000.0,
        "availableStock": 12,
        "available": true
      },
      {
        "skuId": 105,
        "productName": "Áo Polo Pique Cổ Bẻ",
        "color": "Đen",
        "size": "L",
        "barcode": "893850123405",
        "imageUrl": null,
        "unitPrice": 0,
        "quantity": 1,
        "totalPrice": 0,
        "availableStock": 0,
        "available": false,
        "unavailableReason": "HIDDEN"
      }
    ]
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

- `availableStock` là tồn kho khả dụng. `available: false` áp dụng khi SKU hết hàng hoặc ngừng bán.
- SKU đã ẩn có `unavailableReason: "HIDDEN"`. Dòng vẫn giữ tên, ảnh nếu có và số lượng trong `totalItems`. Đơn giá và thành tiền bằng 0. Khách có thể xóa dòng này khỏi giỏ.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 2. Thêm sản phẩm vào giỏ (FR-35A)

- **Endpoint:** `POST /api/v1/cart/items`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Thêm biến thể (SKU) vào giỏ; nếu SKU đã có trong giỏ thì cộng dồn số lượng. Kiểm tra tồn kho khả dụng.

### Request Body
```json
{
  "skuId": 101,
  "quantity": 1
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `skuId` | Long | Có | ID biến thể sản phẩm |
| `quantity` | Integer | Có | Số lượng thêm (`>= 1`) |
| `retainUnavailable` | Boolean | Không | Gửi `true` khi chuyển giỏ khách sang giỏ đăng nhập. Giữ SKU đã ẩn của sản phẩm công khai dưới dạng dòng không khả dụng. Nếu dòng đã có, giữ số lượng hiện tại khi gửi lại. Mặc định `false`. |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Thêm sản phẩm vào giỏ hàng thành công",
  "result": {
    "cartId": 1,
    "totalItems": 1,
    "subTotal": 350000.0,
    "items": [
      {
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "imageUrl": null,
        "unitPrice": 350000.0,
        "quantity": 1,
        "totalPrice": 350000.0
      }
    ]
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 409 Conflict** (`4110 CART_SKU_UNAVAILABLE`): SKU đã ẩn và yêu cầu không gửi `retainUnavailable: true`.
- **HTTP 404 Not Found** (`404 VARIANT_NOT_FOUND`): Không tìm thấy SKU.
- **HTTP 400 Bad Request** (`400 INSUFFICIENT_STOCK`): Không đủ tồn kho cho SKU đã chọn.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 3. Cập nhật số lượng sản phẩm trong giỏ (FR-35A)

- **Endpoint:** `PUT /api/v1/cart/items/{skuId}`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Đặt lại số lượng của một mặt hàng trong giỏ.

### Request Body
```json
{
  "quantity": 2
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `quantity` | Integer | Có | Số lượng mới (`>= 1`) |

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `skuId` | Long | Có | ID SKU |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Cập nhật số lượng sản phẩm trong giỏ thành công",
  "result": {
    "cartId": 1,
    "totalItems": 1,
    "subTotal": 700000.0,
    "items": [
      {
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "imageUrl": null,
        "unitPrice": 350000.0,
        "quantity": 2,
        "totalPrice": 700000.0
      }
    ]
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 404 Not Found** (`404 CART_ITEM_NOT_FOUND`): Không tìm thấy sản phẩm trong giỏ hàng.
- **HTTP 409 Conflict** (`4110 CART_SKU_UNAVAILABLE`): SKU đã ẩn. Có thể xóa dòng khỏi giỏ.
- **HTTP 400 Bad Request** (`400 INSUFFICIENT_STOCK`): Không đủ tồn kho cho SKU đã chọn.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 4. Xóa sản phẩm khỏi giỏ hàng (FR-35A)

- **Endpoint:** `DELETE /api/v1/cart/items/{skuId}`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Xóa một mặt hàng khỏi giỏ và trả về giỏ hàng sau khi xóa.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `skuId` | Long | Có | ID SKU |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Xóa sản phẩm khỏi giỏ hàng thành công",
  "result": {
    "cartId": 1,
    "totalItems": 0,
    "subTotal": 0,
    "items": []
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 404 Not Found** (`404 CART_ITEM_NOT_FOUND`): Không tìm thấy sản phẩm trong giỏ hàng.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 5. Xóa sạch giỏ hàng (FR-35A)

- **Endpoint:** `DELETE /api/v1/cart`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Xóa toàn bộ mặt hàng trong giỏ.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Xóa sạch giỏ hàng thành công",
  "timestamp": "2026-10-25T15:30:00"
}
```

- `result` và `errors` là null nên không được tuần tự hóa.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 6. Báo giá giỏ hàng với voucher và điểm (FR-47)

Giá của dòng hàng là giá khuyến mãi khi chiến dịch đang diễn ra và còn đủ số suất cho số lượng trong giỏ (số lượng các biến thể cùng sản phẩm được cộng chung); voucher được áp dụng tiếp trên giá đó. `vatAmount` là VAT 10% đã nằm trong `merchandiseAmountDue` (`vatAmount = merchandiseAmountDue - merchandiseAmountDue / 1.1`, làm tròn đồng), không cộng thêm vào số phải trả.

- **Endpoint:** `POST /api/v1/cart/quote`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Tính trước giá giỏ hàng sau voucher rồi đến điểm tích lũy (điểm giảm trên phần hàng hóa còn lại, không giảm phí ship). Chỉ đọc: không giữ voucher, điểm hay tồn kho. Response `Cache-Control: no-store`.

### Request Body
```json
{
  "voucherCode": "SAVE10",
  "redeemedPoints": 2,
  "selectedSkuIds": [11]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `voucherCode` | String | Không | Mã giảm giá, tối đa 50 ký tự |
| `redeemedPoints` | BigDecimal | Không | Số điểm muốn dùng, số nguyên `>= 0` (mặc định 0) |
| `selectedSkuIds` | List&lt;Long&gt; | Không | Danh sách tối đa 200 SKU cần báo giá. Khi không gửi trường này, bỏ qua các dòng `HIDDEN`. Mảng rỗng hoặc SKU ngoài giỏ trả `400 INVALID_REQUEST`. |
| `demoItems` | List&lt;Object&gt; | Chỉ dành cho demo | 1–200 dòng `{ "skuId": 11, "quantity": 2 }`. Mã SKU phải dương và duy nhất. Số lượng từ 1 đến 999. |

Khách hàng demo gửi `demoItems` thay cho `selectedSkuIds`, với `redeemedPoints` bằng 0 hoặc bỏ trống. Nếu không gửi dòng hàng, API trả HTTP 400 `CART_EMPTY`. Máy chủ kiểm tra SKU công khai và tồn khả dụng rồi tính giá hiện tại và voucher. Báo giá demo không dùng số dư điểm hoặc voucher có hạn mức theo từng khách hàng. Tài khoản khách hàng thông thường gửi `demoItems` nhận HTTP 400 `INVALID_REQUEST`.


### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Tính ưu đãi giỏ hàng thành công",
  "result": {
    "items": [
      {
        "skuId": 11,
        "productName": "Áo sơ mi",
        "quantity": 1,
        "unitPrice": 10000.0,
        "totalPrice": 10000.0,
        "discountAmount": 1000.0,
        "pointsDiscountAmount": 2000.0
      }
    ],
    "subTotal": 10000.0,
    "voucherCode": "SAVE10",
    "freeShipping": false,
    "voucherDiscount": 1000.0,
    "remainingMerchandiseAmount": 9000.0,
    "redeemedPoints": 2,
    "pointsDiscount": 2000.0,
    "allowedRedeemedPoints": 9,
    "availablePoints": 20,
    "policyStatus": "ENABLED",
    "loyaltyPolicyId": 7,
    "loyaltyPolicyVersion": 2,
    "redeemCurrencyPerPoint": 1000.0,
    "merchandiseAmountDue": 7000.0,
    "vatAmount": 636.0,
    "quoteFingerprint": "opaque-server-token"
  },
  "timestamp": "2026-10-31T12:00:00"
}
```

- `freeShipping = true` khi voucher loại `FREE_SHIP` (xem [api-promotion.md](./api-promotion.md)). `quoteFingerprint` là token do server phát sinh (bao hàm cả danh sách `selectedSkuIds` và đơn giá từng dòng), gửi lại khi checkout.
- `subTotal` là tiền hàng sau giá sale. `tierName`, `tierDiscountPercent`, `tierDiscount` và `items[].tierDiscountAmount` mô tả giảm giá theo hạng mà server xác định từ doanh số đã thanh toán. Sau đó áp voucher (ngưỡng trên tiền hàng đủ điều kiện đã giảm theo hạng), rồi áp điểm. `remainingMerchandiseAmount = subTotal − tierDiscount − voucherDiscount`. `merchandiseAmountDue = remainingMerchandiseAmount − pointsDiscount`.
- `tierFreeShipping` cho biết tiền hàng sau giảm hạng đạt ngưỡng miễn phí vận chuyển. `freeShipping` biểu thị voucher miễn phí vận chuyển. Token báo giá cũng bao gồm hạng, tỷ lệ giảm và kết quả xét miễn phí vận chuyển. Không xác định được hạng thì giảm giá bằng 0.
- Danh sách chọn có dòng `HIDDEN` trả HTTP 409 kèm `code: 4110` và `errorCode: "CART_SKU_UNAVAILABLE"`. Tải lại giỏ trước khi yêu cầu báo giá mới.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 400 Bad Request** (`400 CART_EMPTY`): Giỏ hàng đang trống.
- **HTTP 404 Not Found** (`4101 VOUCHER_UNKNOWN`): Không tìm thấy mã Voucher.
- **HTTP 400 Bad Request** (`4102 VOUCHER_PAUSED`): Voucher đang tạm dừng.
- **HTTP 400 Bad Request** (`4103 VOUCHER_NOT_STARTED`): Voucher chưa đến thời gian sử dụng.
- **HTTP 400 Bad Request** (`4104 VOUCHER_EXPIRED`): Voucher đã hết hạn.
- **HTTP 409 Conflict** (`4105 VOUCHER_EXHAUSTED`): Voucher đã hết lượt sử dụng.
- **HTTP 400 Bad Request** (`4106 VOUCHER_NOT_APPLICABLE`): Voucher không áp dụng cho giỏ hàng này.
- **HTTP 409 Conflict** (`4202 LOYALTY_POLICY_UNAVAILABLE`): Chưa cấu hình chính sách điểm.
- **HTTP 409 Conflict** (`4203 LOYALTY_POLICY_DISABLED`): Chính sách đổi điểm đang tắt.
- **HTTP 409 Conflict** (`4204 INSUFFICIENT_POINTS`): Số điểm yêu cầu vượt quá mức cho phép hiện tại.
- **HTTP 409 Conflict** (`4208 LOYALTY_STATE_CONFLICT`): Trạng thái điểm đã thay đổi. Tải lại và thử lại.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 7. Đặt hàng trực tuyến (FR-35B)

Đơn dùng giá khuyến mãi tại thời điểm đặt nếu chiến dịch còn hiệu lực và đủ số suất; các suất giới hạn được trừ nguyên tử trong cùng giao dịch và hoàn lại khi đơn bị hủy (mục 11). Nếu suất bị đơn khác lấy mất giữa lúc báo giá và đặt, API trả HTTP 409 `QUOTE_CHANGED` (4107) để khách báo giá lại. `vatAmount` trong phản hồi đơn hàng là VAT 10% nằm trong `totalAmount` (đã gồm phí vận chuyển); giá đã bao gồm VAT nên tổng tiền không đổi.

- **Endpoint:** `POST /api/v1/orders/checkout`
- **Quyền hạn:** `hasRole('CUSTOMER')`
- **Mô tả:** Chốt giỏ hàng, tạm giữ tồn kho, và áp dụng voucher hoặc điểm theo báo giá. Server tính lại phí cho các SKU được mua theo 300 g mỗi món và cùng quy tắc với API báo giá giao hàng. Gửi lại cùng nội dung và khóa của đơn đã tạo trả HTTP 200. [Quy tắc tính phí giao hàng](./api-shipping.md#1-tính-phí-vận-chuyển-tự-động-fr-41).

### Request Body
```json
{
  "deliveryAddress": "Số 123 Đường Nguyễn Trãi, Phường Bến Thành, Thành phố Hồ Chí Minh",
  "province": "Thành phố Hồ Chí Minh",
  "ward": "Phường Bến Thành",
  "receiverName": "Nguyễn Văn A",
  "receiverPhone": "0987654321",
  "voucherCode": "FASEARCH10",
  "redeemedPoints": 2,
  "quoteFingerprint": "opaque-server-token",
  "expectedMerchandiseAmountDue": 565000.00,
  "checkoutKey": "client-generated-idempotency-key",
  "paymentMethod": "VNPAY",
  "shippingFee": 25000.00,
  "note": "Giao vào giờ hành chính",
  "deliveryLatitude": 10.8070354,
  "deliveryLongitude": 106.6287031,
  "selectedSkuIds": [101, 105]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `deliveryAddress` | String | Không | Địa chỉ dạng `số nhà/tên đường, phường/xã, tỉnh/thành phố`, tối đa 255 ký tự. Nếu bỏ trống, dùng địa chỉ đã lưu trong hồ sơ. Địa chỉ phải khớp khu vực khai báo. |
| `province` | String | Có | Tên tỉnh/thành phố trong danh mục hiện hành, tối đa 100 ký tự. |
| `ward` | String | Có | Tên phường, xã hoặc đặc khu thuộc tỉnh/thành phố, tối đa 100 ký tự. Dấu tiếng Việt phải khớp danh mục và địa chỉ giao hàng. |
| `receiverName` | String | Không | Tên người nhận |
| `receiverPhone` | String | Không | SĐT người nhận |
| `voucherCode` | String | Không | Mã giảm giá, tối đa 50 ký tự |
| `redeemedPoints` | BigDecimal | Không | Số điểm dùng, số nguyên `>= 0` |
| `quoteFingerprint` | String | Không | Token từ `POST /api/v1/cart/quote`, tối đa 64 ký tự |
| `expectedMerchandiseAmountDue` | BigDecimal | Không | Tiền hàng phải trả theo quote (`>= 0`) |
| `checkoutKey` | String | Không | Khóa chống trùng, 1 - 100 ký tự; bắt buộc nếu có voucher / điểm |
| `paymentMethod` | String | Không | Chế độ thanh toán, lưu vào đơn (`checkout_payment_mode`): `COD` (mặc định khi bỏ trống), `STRIPE`, `VNPAY`; giá trị khác trả `400 INVALID_REQUEST`. Đơn tổng tiền 0 chỉ nhận `COD`. Chế độ này quyết định kênh thu tiền hợp lệ ở mục 10 và [api-payment.md](./api-payment.md) mục 3 |
| `shippingFee` | BigDecimal | Không | Phí đã báo cho khách. Nếu gửi, giá trị phải khớp phí server tính sau miễn phí vận chuyển theo hạng hoặc voucher `FREE_SHIP`. Nếu bỏ trống, server vẫn tính và thu phí. |
| `note` | String | Không | Ghi chú đơn hàng |
| `deliveryLatitude` | Double | Không | Vĩ độ giao hàng `[-90, 90]`, gửi cùng `deliveryLongitude` |
| `deliveryLongitude` | Double | Không | Kinh độ giao hàng `[-180, 180]`, gửi cùng `deliveryLatitude` |
| `selectedSkuIds` | List&lt;Long&gt; | Không | Danh sách tối đa 200 SKU cần đặt. Khi không gửi trường này, bỏ qua các dòng `HIDDEN`. Sau khi đặt, giỏ chỉ xóa các dòng đã mua. Danh sách khác báo giá trả `409 QUOTE_CHANGED`. |

Đơn lưu `tierName`, `tierDiscountPercent`, `tierDiscount`, `tierShippingDiscount` và `items[].tierDiscountAmount`. Các trường này vẫn giữ giá trị tại lúc đặt đơn khi đổi chính sách hạng. `shippingFee` là phí thực thu; VAT 10% là phần nằm trong `totalAmount`.

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo đơn hàng thành công",
  "result": {
    "orderId": 1001,
    "orderCode": "DH-20261025-001",
    "status": "PENDING",
    "customerName": "Nguyễn Văn A",
    "customerPhone": "0987654321",
    "deliveryAddress": "Số 123 Đường Nguyễn Trãi, Phường Bến Thành, Thành phố Hồ Chí Minh",
    "subTotal": 630000.0,
    "discountAmount": 63000.0,
    "redeemedPoints": 2,
    "pointsDiscount": 2000.0,
    "loyaltyPolicyId": 7,
    "loyaltyPolicyVersion": 2,
    "redeemCurrencyPerPointSnapshot": 1000.0,
    "earnedPoints": null,
    "voucherId": 5,
    "voucherCode": "FASEARCH10",
    "voucherCampaignName": "Ưu đãi chào mừng",
    "voucherCampaignVersion": 1,
    "replayed": false,
    "shippingFee": 25000.0,
    "totalAmount": 590000.0,
    "vatAmount": 53636.0,
    "createdAt": "2026-10-25T15:30:00",
    "deliveryLatitude": 10.8070354,
    "deliveryLongitude": 106.6287031,
    "distanceKm": 4.2,
    "shippingMethod": "estimate",
    "paymentStatus": null,
    "paymentMethod": null,
    "checkoutPaymentMode": "VNPAY"
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 400 Bad Request** (`4111 INVALID_SHIPPING_ADDRESS`): Thiếu khu vực, tỉnh/thành phố hoặc phường/xã không hợp lệ, địa chỉ không khớp khu vực, hoặc ghim nằm ngoài TP. Hồ Chí Minh khi chọn thành phố này. Lỗi ghim dùng trường `deliveryLatitude`.
- **HTTP 400 Bad Request** (`400 CART_EMPTY`): Giỏ hàng đang trống.
- **HTTP 404 Not Found** (`4101 VOUCHER_UNKNOWN`): Không tìm thấy mã Voucher.
- **HTTP 400 Bad Request** (`4102 VOUCHER_PAUSED`): Voucher đang tạm dừng.
- **HTTP 400 Bad Request** (`4103 VOUCHER_NOT_STARTED`): Voucher chưa đến thời gian sử dụng.
- **HTTP 400 Bad Request** (`4104 VOUCHER_EXPIRED`): Voucher đã hết hạn.
- **HTTP 409 Conflict** (`4105 VOUCHER_EXHAUSTED`): Voucher đã hết lượt sử dụng.
- **HTTP 400 Bad Request** (`4106 VOUCHER_NOT_APPLICABLE`): Voucher không áp dụng cho giỏ hàng này.
- **HTTP 409 Conflict** (`4202 LOYALTY_POLICY_UNAVAILABLE`): Chưa cấu hình chính sách điểm.
- **HTTP 409 Conflict** (`4203 LOYALTY_POLICY_DISABLED`): Chính sách đổi điểm đang tắt.
- **HTTP 409 Conflict** (`4204 INSUFFICIENT_POINTS`): Số điểm yêu cầu vượt quá mức cho phép hiện tại.
- **HTTP 409 Conflict** (`4208 LOYALTY_STATE_CONFLICT`): Trạng thái điểm đã thay đổi. Tải lại và thử lại.
- **HTTP 409 Conflict** (`4108 IDEMPOTENCY_CONFLICT`): Khóa đặt hàng đã được dùng với dữ liệu khác.
- **HTTP 409 Conflict** (`4107 QUOTE_CHANGED`): Phí giao hàng hoặc báo giá giỏ hàng thay đổi. Báo giá lại và xác nhận.
- **HTTP 409 Conflict** (`4110 CART_SKU_UNAVAILABLE`): Danh sách chọn chứa SKU đã ẩn, hoặc SKU bị ẩn trước khi lưu dòng đơn hàng. Giao dịch được hoàn tác. Tải lại giỏ và báo giá trước khi thử lại.
- **HTTP 400 Bad Request** (`400 INSUFFICIENT_STOCK`): Không đủ tồn kho cho SKU đã chọn.
- **HTTP 500 Internal Server Error** (`500 INTERNAL_SERVER_ERROR`): Đã xảy ra lỗi. Vui lòng thử lại sau.
- **HTTP 403 Forbidden:** Không có vai trò `CUSTOMER`.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 8. Xem danh sách đơn hàng (FR-36)

- **Endpoint:** `GET /api/v1/orders`
- **Quyền hạn:** `hasRole('CUSTOMER') or hasAuthority('PERM_ORDER_VIEW')`
- **Mô tả:** Lấy danh sách đơn hàng có phân trang và bộ lọc. `keyword` tìm đồng thời theo mã đơn, tên khách và số điện thoại, không phân biệt hoa/thường và dấu tiếng Việt (kể cả `đ`), tối đa 100 ký tự; `%` và `_` do người dùng nhập được hiểu là ký tự thường. Khách hàng vẫn chỉ thấy đơn của chính mình khi dùng bất kỳ bộ lọc nào.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi/trang (mặc định: `10`) |
| `sort` | String | Không | Cho phép `id`, `orderDate`, `orderCode`, `status`. Tài khoản demo chỉ được sắp theo `id` và `orderDate`. API bỏ qua các trường ngoài danh sách và dùng `orderDate,desc` khi không còn trường hợp lệ. |
| `status` | OrderStatus | Không | `DRAFT`, `PENDING`, `CONFIRMED`, `PACKING`, `SHIPPING`, `COMPLETED`, `CANCELLED`, `RETURNED` |
| `orderCode` | String | Không | Tìm theo mã đơn hàng (không phân biệt hoa/thường) |
| `customerPhone` | String | Không | Tìm theo SĐT khách hàng (chỉ ADMIN/STAFF) |
| `keyword` | String | Không | Tìm theo mã đơn, tên khách hoặc SĐT; tối đa 100 ký tự |
| `customerId` | Long | Không | Chỉ đơn của một khách theo ID hồ sơ (ADMIN/STAFF có `ORDER_VIEW`). Vai trò `CUSTOMER` luôn bị giới hạn ở đơn của chính mình và tham số này bị bỏ qua |
| `startDate` | LocalDate | Không | Từ ngày đặt `yyyy-MM-dd`, tính từ 00:00 ngày đó (giờ Việt Nam) |
| `endDate` | LocalDate | Không | Đến ngày đặt `yyyy-MM-dd`, gồm cả ngày đó; điều kiện nửa mở `< endDate + 1 ngày 00:00` |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách đơn hàng thành công",
  "result": {
    "content": [
      {
        "orderId": 1001,
        "orderCode": "DH-20261025-001",
        "status": "PENDING",
        "customerName": "Nguyễn Văn A",
        "customerPhone": "0987654321",
        "deliveryAddress": "Số 123 Đường Nguyễn Trãi, Phường 2, Quận 5, TP.HCM",
        "subTotal": 630000.0,
        "discountAmount": 63000.0,
        "redeemedPoints": 2,
        "pointsDiscount": 2000.0,
        "earnedPoints": null,
        "shippingFee": 30000.0,
        "totalAmount": 595000.0,
        "paymentStatus": null,
        "paymentMethod": null,
        "checkoutPaymentMode": "COD",
        "createdAt": "2026-10-25T15:30:00",
        "loyaltyPolicyId": null,
        "loyaltyPolicyVersion": null,
        "redeemCurrencyPerPointSnapshot": null,
        "voucherId": null,
        "voucherCode": null,
        "voucherCampaignName": null,
        "voucherCampaignVersion": null,
        "replayed": null,
        "deliveryLatitude": null,
        "deliveryLongitude": null,
        "distanceKm": null,
        "shippingMethod": null
      }
    ],
    "pageNumber": 0,
    "pageSize": 10,
    "totalElements": 1,
    "totalPages": 1,
    "last": true
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

- `paymentStatus` / `paymentMethod`: trạng thái và phương thức thanh toán từ hóa đơn `PAID` hoặc `REFUNDED` (`null` khi không có hóa đơn tương ứng); danh sách điền bằng MỘT truy vấn hóa đơn cho cả trang (không N+1). Chỉ cộng thêm, không đổi hành vi lọc/phân trang.
- `checkoutPaymentMode`: chế độ thanh toán đã khóa lúc đặt hàng (`COD` | `STRIPE` | `VNPAY`, cột `checkout_payment_mode`); `null` với đơn cũ chưa có chế độ (chấp nhận mọi kênh). Có ở response mục 7, 8, 9, 10, 11. Chỉ cộng thêm.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 9. Xem chi tiết đơn hàng (FR-36)

- **Endpoint:** `GET /api/v1/orders/{id}`
- **Quyền hạn:** `hasRole('CUSTOMER') or hasAuthority('PERM_ORDER_VIEW')`
- **Mô tả:** Lấy chi tiết đơn hàng gồm danh sách dòng hàng, voucher, điểm và trạng thái thanh toán (từ hóa đơn PAID hoặc REFUNDED, null khi không có hóa đơn tương ứng).

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID đơn hàng |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy chi tiết đơn hàng thành công",
  "result": {
    "orderId": 1001,
    "orderCode": "DH-20261025-001",
    "status": "CONFIRMED",
    "customer": {
      "customerId": 1,
      "fullName": "Nguyễn Văn A",
      "phoneNumber": "0987654321"
    },
    "deliveryAddress": "Số 123 Đường Nguyễn Trãi, Phường 2, Quận 5, TP.HCM",
    "note": "Giao vào giờ hành chính",
    "statusHistory": [
      {
        "id": 1,
        "status": "PENDING",
        "at": "2026-10-25T15:30:00",
        "actor": "an.nguyen",
        "note": null
      },
      {
        "id": 2,
        "status": "PACKING",
        "at": "2026-10-25T16:05:12",
        "actor": "an.nguyen",
        "note": "Đã chuẩn bị xong hàng, sẵn sàng giao cho đơn vị vận chuyển"
      }
    ],
    "items": [
      {
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "imageUrl": null,
        "quantity": 1,
        "unitPrice": 350000.0,
        "totalPrice": 350000.0,
        "discountAmount": 0.0,
        "pointsDiscountAmount": 0.0
      }
    ],
    "subTotal": 350000.0,
    "discountAmount": 0.0,
    "redeemedPoints": 0,
    "pointsDiscount": 0.0,
    "loyaltyPolicyId": null,
    "loyaltyPolicyVersion": null,
    "redeemCurrencyPerPointSnapshot": null,
    "earnedPoints": null,
    "voucherId": null,
    "voucherCode": null,
    "shippingFee": 30000.0,
    "totalAmount": 380000.0,
    "createdAt": "2026-10-25T15:30:00",
    "deliveryLatitude": null,
    "deliveryLongitude": null,
    "distanceKm": null,
    "shippingMethod": null,
    "paymentStatus": null,
    "paymentMethod": null,
    "checkoutPaymentMode": "COD",
    "voucherCampaignName": null,
    "voucherCampaignVersion": null,
    "paidAmount": 0,
    "refundedAmount": 0,
    "fulfillmentStop": null,
    "fulfillmentRefundId": null,
    "adminActions": {
      "collectCash": false,
      "complete": false,
      "dispatch": true,
      "reconcileCash": false,
      "cancel": true,
      "stop": null
    }
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

- `checkoutPaymentMode`: chế độ thanh toán đã khóa lúc đặt hàng (`COD` | `STRIPE` | `VNPAY`); `null` với đơn cũ. Đơn `STRIPE`/`VNPAY` chưa thanh toán chỉ nhận lại đúng kênh đó (`OrderPaymentRules.acceptsProvider`, kênh khác trả `400`), nên FE chỉ hiện một nút thanh toán lại theo kênh này; đơn `COD` không có nút thanh toán trực tuyến.
- `adminActions` chỉ có khi người gọi có `PERM_ORDER_VIEW`; mọi cờ do server tính từ trạng thái, hóa đơn, chế độ thanh toán và quyền của người gọi, FE chỉ hiển thị nút theo các cờ này. Tài khoản demo luôn nhận toàn bộ cờ `false` / `stop = null`.

| Cờ | Điều kiện |
| :--- | :--- |
| `collectCash` | Đơn online `SHIPPING`, chưa có hóa đơn, chế độ `COD` (hoặc đơn cũ chưa có chế độ) và chưa có payment attempt, tổng tiền đã ghi nhận; cần `PERM_ORDER_COLLECT_CASH` |
| `complete` | Đơn `SHIPPING` có hóa đơn thanh toán hợp lệ (mục 10); cần `PERM_ORDER_UPDATE_STATUS` |
| `dispatch` | Chế độ `COD` / đơn cũ, hoặc đơn trả trước đã có hóa đơn hợp lệ; cần `PERM_ORDER_UPDATE_STATUS` |
| `reconcileCash` | Đơn cũ đã `COMPLETED` nhưng không có hóa đơn và không có chế độ thanh toán; cần `PERM_ORDER_COLLECT_CASH` (xem [api-payment.md](./api-payment.md) mục 12) |
| `cancel` | Đơn online trước `SHIPPING`, chưa có hóa đơn `PAID`; cần `PERM_ORDER_CANCEL` |
| `stop` | `FAILED_DELIVERY` khi đơn `SHIPPING`; `PAID_CANCELLATION` khi đơn trước `SHIPPING` đã có hóa đơn `PAID`; cần `PERM_ORDER_CANCEL`, đơn không phải POS |

- `fulfillmentStop` và `fulfillmentRefundId` (cần thêm `PERM_RETURN_VIEW`) cho biết đơn đã bị dừng giao và yêu cầu hoàn tiền tạo cùng lúc.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 403 Forbidden** (`403 FORBIDDEN`): Bạn không có quyền truy cập.
- **HTTP 404 Not Found** (`404 ORDER_NOT_FOUND`): Không tìm thấy đơn hàng.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 10. Cập nhật trạng thái đơn hàng (FR-37)

- **Endpoint:** `PATCH /api/v1/orders/{id}/status`
- **Quyền hạn:** `hasAuthority('PERM_ORDER_UPDATE_STATUS')`
- **Mô tả:** Chuyển trạng thái tuần tự `PENDING` → `CONFIRMED` → `PACKING` → `SHIPPING` → `COMPLETED`; đơn đã hủy / hoàn tất / trả lại không đổi được. Chuyển sang `COMPLETED` luôn cần hóa đơn thanh toán hợp lệ (`PAID`, `totalActualPaid` bằng đúng `totalAmount`, phương thức khớp chế độ thanh toán của đơn: `COD` → `CASH`, `STRIPE` → `STRIPE`, `VNPAY` → `VNPAY_QR`; đơn cũ không có chế độ chấp nhận phương thức bất kỳ). Đơn tổng tiền 0 cần hóa đơn `CASH` ghi nhận tiền nhận 0, không có dòng thanh toán. Đơn `STRIPE` / `VNPAY` cũng cần hóa đơn hợp lệ trước khi sang `SHIPPING`. Kiểm tra chạy dưới khóa dòng đơn; thiếu hóa đơn trả `400 INVALID_REQUEST` "Đơn cần có hóa đơn thanh toán hợp lệ." Khi `COMPLETED`, tồn vật lý trừ đúng một lần và tồn giữ chỗ giảm tương ứng; khóa SKU lấy theo thứ tự tăng dần. Đơn POS và đơn `DRAFT` không đổi trạng thái qua endpoint này.

### Lịch sử trạng thái (`statusHistory`)
Mỗi lần tạo đơn, lưu nháp POS, chuyển trạng thái, hủy, thu tiền hoàn tất, xác nhận thanh toán của cổng và hoàn trả tạo đúng một sự kiện trong bảng `don_hang_su_kien`, cùng giao dịch với thay đổi trạng thái. Mỗi sự kiện có `id`, `status`, `at`, `actor` (tên đăng nhập; `null` với sự kiện hệ thống) và `note` (ghi chú nguyên văn, tối đa 1000 ký tự; `null` nếu không có), sắp theo `at` tăng dần. Chỉ người có `ORDER_VIEW` nhận danh sách này; tài khoản demo nhận `actor` và `note` là `null`; khách hàng nhận danh sách rỗng và thấy ghi chú tiến trình trong `note` theo dạng `[STATUS]: <ghi chú>` và lý do hủy theo dạng `[HỦY ĐƠN - KHÁCH HÀNG]: <lý do>`. Đơn tạo trước V45 không có sự kiện và giữ ghi chú cũ dưới dạng văn bản. Phiên demo xem đơn của người khác nhận `note: null` ở cấp đơn, kể cả với đơn trước V45.

### Request Body
```json
{
  "status": "PACKING",
  "note": "Đã chuẩn bị xong hàng, sẵn sàng giao cho đơn vị vận chuyển"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `status` | OrderStatus | Có | Trạng thái kế tiếp |
| `note` | String | Không | Ghi chú tiến trình |

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID đơn hàng |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Cập nhật trạng thái đơn hàng thành công",
  "result": {
    "orderId": 1001,
    "orderCode": "DH-20261025-001",
    "status": "PACKING",
    "customer": {
      "customerId": 1,
      "fullName": "Nguyễn Văn A",
      "phoneNumber": "0987654321"
    },
    "deliveryAddress": "Số 123 Đường Nguyễn Trãi, Phường 2, Quận 5, TP.HCM",
    "note": "Giao vào giờ hành chính",
    "statusHistory": [
      {
        "id": 1,
        "status": "PENDING",
        "at": "2026-10-25T15:30:00",
        "actor": "an.nguyen",
        "note": null
      },
      {
        "id": 2,
        "status": "PACKING",
        "at": "2026-10-25T16:05:12",
        "actor": "an.nguyen",
        "note": "Đã chuẩn bị xong hàng, sẵn sàng giao cho đơn vị vận chuyển"
      }
    ],
    "items": [],
    "subTotal": 350000.0,
    "shippingFee": 30000.0,
    "totalAmount": 380000.0,
    "createdAt": "2026-10-25T15:30:00",
    "discountAmount": 0,
    "redeemedPoints": 0,
    "pointsDiscount": 0,
    "loyaltyPolicyId": null,
    "loyaltyPolicyVersion": null,
    "redeemCurrencyPerPointSnapshot": null,
    "earnedPoints": null,
    "voucherId": null,
    "voucherCode": null,
    "voucherCampaignName": null,
    "voucherCampaignVersion": null,
    "paidAmount": 0,
    "refundedAmount": 0,
    "paymentStatus": null,
    "paymentMethod": null,
    "deliveryLatitude": null,
    "deliveryLongitude": null,
    "distanceKm": null,
    "shippingMethod": null,
    "checkoutPaymentMode": "COD"
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 404 Not Found** (`404 ORDER_NOT_FOUND`): Không tìm thấy đơn hàng.
- **HTTP 404 Not Found** (`404 INVENTORY_NOT_FOUND`): Không tìm thấy bản ghi kho.
- **HTTP 409 Conflict** (`4208 LOYALTY_STATE_CONFLICT`): Trạng thái điểm đã thay đổi. Tải lại và thử lại.
- **HTTP 500 Internal Server Error** (`500 INTERNAL_SERVER_ERROR`): Đã xảy ra lỗi. Vui lòng thử lại sau.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 11. Hủy đơn hàng (FR-38)

- **Endpoint:** `POST /api/v1/orders/{id}/cancel`
- **Quyền hạn:** `hasRole('CUSTOMER') or hasAuthority('PERM_ORDER_CANCEL')`
- **Mô tả:** Hủy đơn, trả giữ chỗ tồn kho, suất khuyến mãi giới hạn, voucher và điểm giữ chỗ trong cùng transaction (FR-40). Đơn đã `COMPLETED` / `RETURNED` không hủy được (dùng luồng đổi trả). Hai kết cục dừng giao do nhân viên chọn rõ ràng qua `outcome` (khách hàng và đơn POS không dùng được):
  - `FAILED_DELIVERY`: đơn `SHIPPING` (đã thu hay chưa). Bắt buộc `stockRecovered = true` để xác nhận hàng đã về kho; hàng quay lại tồn khả dụng bằng cách trả giữ chỗ, không nhập kho lần hai.
  - `PAID_CANCELLATION`: đơn `PENDING` / `CONFIRMED` / `PACKING` đã có hóa đơn `PAID`.
  - Đơn chưa có hóa đơn `PAID` trước `SHIPPING` hủy với `outcome` bỏ trống.
  Server tính kết cục mong đợi dưới khóa dòng đơn; `outcome` lệch trạng thái hiện tại (đơn đã đổi trong lúc thao tác) trả `400 INVALID_REQUEST`. Với đơn đã có hóa đơn `PAID`, cùng transaction tạo một yêu cầu hoàn tiền bền vững (`order_return` loại dừng giao, trạng thái `RECEIVED`, số tiền bằng `totalActualPaid`, gồm phí ship); mỗi đơn có tối đa một yêu cầu như vậy (unique index). Hoàn tiền thực hiện bằng `POST /api/v1/admin/returns/{id}/refund` ([api-return.md](./api-return.md)); hoàn tiền này đảo toàn bộ điểm thưởng và trả lại toàn bộ điểm đã dùng, không cần kiểm nhận hàng. Sau khi commit, mọi Stripe Checkout Session còn mở của đơn được hết hạn (`EXPIRED`); session đã thanh toán trước đó giữ nguyên để webhook chuyển sang `REVIEW_REQUIRED`, không bao giờ ghi đè `SETTLED`.

### Request Body
```json
{
  "reason": "Khách hàng đổi ý muốn chọn size khác"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `reason` | String | Có | Lý do hủy đơn, tối đa 500 ký tự |
| `outcome` | String | Có khi đơn đang giao hoặc đã thu tiền | `FAILED_DELIVERY` hoặc `PAID_CANCELLATION`; bỏ trống khi đơn chưa thu tiền và chưa giao |
| `stockRecovered` | Boolean | Có với `FAILED_DELIVERY` | Phải là `true`: nhân viên xác nhận đã thu hồi đủ hàng còn bán được |

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID đơn hàng |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Hủy đơn hàng thành công",
  "result": {
    "orderId": 1001,
    "orderCode": "DH-20261028-001",
    "status": "CANCELLED",
    "customer": {
      "customerId": 1,
      "fullName": "Nguyễn Văn A",
      "phoneNumber": "0987654321"
    },
    "deliveryAddress": "Số 123 Đường Nguyễn Trãi, Phường 2, Quận 5, TP.HCM",
    "note": null,
    "statusHistory": [],
    "items": [],
    "subTotal": 630000.0,
    "shippingFee": 30000.0,
    "totalAmount": 660000.0,
    "paymentStatus": null,
    "paymentMethod": null,
    "createdAt": "2026-10-28T15:20:00",
    "discountAmount": 0,
    "redeemedPoints": 0,
    "pointsDiscount": 0,
    "loyaltyPolicyId": null,
    "loyaltyPolicyVersion": null,
    "redeemCurrencyPerPointSnapshot": null,
    "earnedPoints": null,
    "voucherId": null,
    "voucherCode": null,
    "voucherCampaignName": null,
    "voucherCampaignVersion": null,
    "paidAmount": 0,
    "refundedAmount": 0,
    "fulfillmentStop": null,
    "deliveryLatitude": null,
    "deliveryLongitude": null,
    "distanceKm": null,
    "shippingMethod": null,
    "checkoutPaymentMode": "COD"
  },
  "timestamp": "2026-10-28T15:30:00"
}
```

Khi dừng giao có thu tiền, `fulfillmentStop` mang kết cục đã áp dụng, `paidAmount` là số tiền sẽ hoàn và `fulfillmentRefundId` là mã yêu cầu hoàn tiền.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 403 Forbidden** (`403 FORBIDDEN`): Bạn không có quyền truy cập.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 404 Not Found** (`404 ORDER_NOT_FOUND`): Không tìm thấy đơn hàng.
- **HTTP 404 Not Found** (`404 INVENTORY_NOT_FOUND`): Không tìm thấy bản ghi kho.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): "Trạng thái đơn đã thay đổi hoặc chưa xác nhận thu hồi hàng." — `outcome` không khớp trạng thái hiện tại, thiếu `stockRecovered`, hoặc khách / đơn POS dùng kết cục dừng giao; "Hóa đơn cần đối soát trước khi hoàn tiền." — hóa đơn không hợp lệ để lập yêu cầu hoàn tiền.
- **HTTP 409 Conflict** (`4208 LOYALTY_STATE_CONFLICT`): Trạng thái điểm đã thay đổi. Tải lại và thử lại.
- **HTTP 500 Internal Server Error** (`500 INTERNAL_SERVER_ERROR`): Đã xảy ra lỗi. Vui lòng thử lại sau.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.
- **Ghi chú:** lý do hủy được lưu thành sự kiện `CANCELLED` trong `statusHistory` (người hủy và lý do nguyên văn), không còn nối vào `note`. Phiên thanh toán đến muộn sau khi đơn đã hủy chuyển sang `REVIEW_REQUIRED` để đối soát, không tự hoàn tiền; khách hàng tự hủy chỉ áp dụng cho đơn `PENDING` / `CONFIRMED` chưa thu tiền.

---

## 12. Lưu tạm đơn hàng POS (FR-39)

- **Endpoint:** `POST /api/v1/orders/pos/draft`
- **Quyền hạn:** `hasAuthority('PERM_POS_USE')`
- **Mô tả:** Thu ngân tạm lưu đơn đang tính dở để phục vụ khách khác. Đơn có trạng thái `DRAFT`, không tạm giữ tồn kho (chỉ kiểm tra tồn khả dụng lúc lưu) và không trừ suất khuyến mãi; đơn giá của dòng đã là giá chiến dịch đang diễn ra (xem mục 14).

### Request Body
```json
{
  "requestKey": "590bf89f-4c5f-4b66-97af-6073d13c2cf6",
  "customerPhone": "0987654321",
  "note": "Khách đang chọn thêm màu khác",
  "items": [
    {
      "skuId": 101,
      "quantity": 1
    }
  ]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `requestKey` | UUID | Khi thay nháp | BFF luôn gửi khóa. Gửi lại cùng khóa, thu ngân và nội dung trả cùng đơn đã lưu. Đổi nội dung trả `409 IDEMPOTENCY_CONFLICT`. |
| `replacesDraftId` | Long | Không | ID nháp POS còn mở. Máy chủ khóa nháp cũ và hủy nháp đó trong cùng giao dịch tạo nháp mới. Nếu tạo nháp thất bại, nháp cũ vẫn mở. |
| `customerPhone` | String | Không | Số điện thoại chính xác, 9 đến 11 chữ số hoặc `+84` theo sau bởi 9 chữ số. Yêu cầu có khóa phải khớp một hồ sơ khách hàng. Yêu cầu cũ không có khóa ghi số chưa có hồ sơ vào ghi chú. |
| `note` | String | Không | Ghi chú |
| `items` | List<PosDraftItemReq> | Có | Từ 1 đến 100 dòng, mỗi SKU xuất hiện một lần |
| `items[].skuId` | Long | Có | ID biến thể sản phẩm |
| `items[].quantity` | Integer | Có | Số lượng từ 1 đến 999 |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạm lưu đơn hàng tại quầy POS thành công",
  "result": {
    "orderId": 1002,
    "orderCode": "POS-20261028-001",
    "status": "DRAFT",
    "customer": {
      "customerId": 1,
      "fullName": "Nguyễn Văn A",
      "phoneNumber": "0987654321"
    },
    "deliveryAddress": "Bán tại quầy (POS)",
    "note": "Khách đang chọn thêm màu khác",
    "items": [
      {
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "imageUrl": null,
        "quantity": 1,
        "unitPrice": 350000.0,
        "totalPrice": 350000.0,
        "discountAmount": 0,
        "pointsDiscountAmount": 0
      }
    ],
    "subTotal": 350000.0,
    "discountAmount": 0.0,
    "shippingFee": 0.0,
    "totalAmount": 350000.0,
    "createdAt": "2026-10-28T15:25:00",
    "redeemedPoints": 0,
    "pointsDiscount": 0,
    "loyaltyPolicyId": null,
    "loyaltyPolicyVersion": null,
    "redeemCurrencyPerPointSnapshot": null,
    "earnedPoints": null,
    "voucherId": null,
    "voucherCode": null,
    "voucherCampaignName": null,
    "voucherCampaignVersion": null,
    "paidAmount": 0,
    "refundedAmount": 0,
    "paymentStatus": null,
    "paymentMethod": null,
    "deliveryLatitude": null,
    "deliveryLongitude": null,
    "distanceKm": null,
    "shippingMethod": null
  },
  "timestamp": "2026-10-28T15:25:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 404 Not Found** (`404 VARIANT_NOT_FOUND`): Không tìm thấy SKU.
- **HTTP 404 Not Found** (`404 INVENTORY_NOT_FOUND`): Không tìm thấy bản ghi kho.
- **HTTP 400 Bad Request** (`400 INSUFFICIENT_STOCK`): Không đủ tồn kho cho SKU đã chọn.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- **HTTP 409 Conflict:** Khóa đã được dùng với nội dung khác, hoặc nháp cần thay đã đóng hay hết hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 13. Thao tác đơn tạm tại quầy POS (FR-39)

Tài khoản có `POS_USE` dùng `/quan-tri/pos`. Đường dẫn cũ `/kenh-ban/pos` chuyển tới trang này. Voucher và báo cáo vẫn dùng trang quản trị tích hợp với quyền tương ứng.

| Endpoint | Kết quả |
| :--- | :--- |
| `GET /api/v1/orders/pos/drafts?page=0` | `PageResponse<OrderDetailRes>`. Mỗi trang 10 nháp, mới nhất trước, theo ngày lập và ID. `content` chứa chi tiết theo mẫu mục 12. |
| `GET /api/v1/orders/pos/drafts/{id}` | Chi tiết nháp POS còn mở. HTTP 404 nếu ID không thuộc nháp đang mở. |
| `POST /api/v1/orders/pos/drafts/{id}/cancel` | Hủy nháp POS còn mở với `{"reason":"Khách đổi ý"}`. HTTP 409 nếu nháp đã đóng hoặc hết hạn. |
| `GET /api/v1/orders/pos/receipts/{id}` | Chi tiết tiền và dòng hàng của đơn POS `COMPLETED` có hóa đơn `PAID`. Không trả khách hàng, địa chỉ hoặc ghi chú. Các đơn khác trả 404. |
| `GET /api/v1/orders/pos/customers?phone={phone}` | Tra cứu chính xác bằng 9 đến 11 chữ số hoặc `+84` theo sau bởi 9 chữ số. Trả `customerId`, `fullName`, `availablePoints` và `tierName` nếu có. Không tìm thấy trả 404. Tài khoản demo trả 403 (`DEMO_READ_ONLY`). Giới hạn tần suất trong bộ nhớ: tối đa `120` lượt/giờ theo tài khoản thu ngân (tính cả lượt không tìm thấy); vượt quá trả **HTTP 429 Too Many Requests** (`TOO_MANY_REQUESTS` (429): `"Bạn thao tác quá nhiều lần. Vui lòng thử lại sau"`). |

Các thao tác trên cần `POS_USE`. Nháp hết hạn sau bảy ngày từ lúc lập. Danh sách, mở nháp, thay nháp, hủy nháp, báo giá và thu tiền chỉ dùng nháp còn hiệu lực. Dữ liệu nháp hết hạn vẫn lưu để tra cứu lịch sử. Nháp không giữ tồn kho, voucher, điểm hoặc suất khuyến mãi. Máy chủ kiểm tra trạng thái nháp trong cùng khóa dòng đơn khi thay, hủy hoặc thu tiền.

---

## 14. Báo giá đơn tạm POS (FR-47)

- **Endpoint:** `POST /api/v1/orders/pos/{orderId}/quote`
- **Quyền hạn:** `hasAuthority('PERM_POS_USE')`
- **Mô tả:** Báo giá voucher / điểm cho nháp POS còn hiệu lực theo các dòng hàng và khách hàng đã gắn. Cùng dạng `result` như mục 6, thêm `orderId`; chỉ đọc, không giữ voucher / điểm / tồn kho. Đơn không gắn khách hàng không dùng được điểm.
- Tài khoản demo chỉ báo giá được nháp POS không gắn khách hàng.

### Request Body
```json
{
  "voucherCode": "SAVE10",
  "redeemedPoints": 2
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `voucherCode` | String | Không | Mã giảm giá, tối đa 50 ký tự |
| `redeemedPoints` | BigDecimal | Không | Số điểm muốn dùng, số nguyên `>= 0` |

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `orderId` | Long | Có | ID đơn hàng |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "POS quote calculated",
  "result": {
    "orderId": 1002,
    "items": [
      {
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "quantity": 1,
        "unitPrice": 350000.0,
        "totalPrice": 350000.0,
        "discountAmount": 35000.0,
        "pointsDiscountAmount": 2000.0,
        "originalUnitPrice": 500000.0,
        "saleRemaining": 12
      }
    ],
    "subTotal": 350000.0,
    "voucherCode": "SAVE10",
    "freeShipping": false,
    "voucherDiscount": 35000.0,
    "remainingMerchandiseAmount": 315000.0,
    "redeemedPoints": 2,
    "pointsDiscount": 2000.0,
    "allowedRedeemedPoints": 20,
    "availablePoints": 150,
    "policyStatus": "ENABLED",
    "loyaltyPolicyId": 7,
    "loyaltyPolicyVersion": 2,
    "redeemCurrencyPerPoint": 1000.0,
    "merchandiseAmountDue": 313000.0,
    "quoteFingerprint": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

- Gửi `quoteFingerprint` từ báo giá mới nhất trong mọi lần thu tiền nháp POS qua `POST /api/v1/payments/process`. Gửi kèm `voucherCode` và `redeemedPoints` nếu có. [Thu tiền POS](./api-payment.md#3-thực-hiện-thanh-toán--xuất-hóa-đơn-fr-43)
- **Hạng thành viên:** Khi nháp có khách liên kết, server lưu tên và tỷ lệ giảm hạng tại lúc tạo nháp. Báo giá và thu tiền tính lại số tiền giảm theo tỷ lệ đã lưu trên giá sale hiện tại, sau đó áp voucher và điểm. POS không thu phí vận chuyển. Nháp cũ chưa có snapshot dùng hạng hiện tại, rồi lưu snapshot khi thu tiền.
- **Giá khuyến mãi:** Báo giá POS tính lại theo chiến dịch đang diễn ra ([api-sale-campaign.md](./api-sale-campaign.md)). Dòng đang giảm giá có thêm `originalUnitPrice` (giá thường cộng phụ thu biến thể) và, với mục giới hạn, `saleRemaining` (số suất còn); dòng không giảm giá không có hai trường này. Báo giá chỉ đọc, không trừ suất. Suất được trừ khi thu tiền; thua cuộc đua hoặc chiến dịch đã kết thúc thì thu tiền trả `409 4107 QUOTE_CHANGED` và cần báo giá lại.

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized** (`401 UNAUTHENTICATED`): Bạn cần đăng nhập để truy cập tài nguyên này.
- **HTTP 403 Forbidden** (`403 FORBIDDEN`): Bạn không có quyền truy cập.
- **HTTP 403 Forbidden** (`4601 DEMO_READ_ONLY`): Tài khoản demo yêu cầu báo giá nháp POS có gắn khách hàng.
- **HTTP 404 Not Found** (`404 ORDER_NOT_FOUND`): Không tìm thấy đơn hàng.
- **HTTP 404 Not Found** (`404 CUSTOMER_NOT_FOUND`): Không tìm thấy khách hàng.
- **HTTP 409 Conflict** (`4107 QUOTE_CHANGED`): Báo giá giỏ hàng đã thay đổi. Tải lại và xác nhận.
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 400 Bad Request** (`400 CART_EMPTY`): Giỏ hàng đang trống.
- **HTTP 404 Not Found** (`4101 VOUCHER_UNKNOWN`): Không tìm thấy mã Voucher.
- **HTTP 400 Bad Request** (`4102 VOUCHER_PAUSED`): Voucher đang tạm dừng.
- **HTTP 400 Bad Request** (`4103 VOUCHER_NOT_STARTED`): Voucher chưa đến thời gian sử dụng.
- **HTTP 400 Bad Request** (`4104 VOUCHER_EXPIRED`): Voucher đã hết hạn.
- **HTTP 409 Conflict** (`4105 VOUCHER_EXHAUSTED`): Voucher đã hết lượt sử dụng.
- **HTTP 400 Bad Request** (`4106 VOUCHER_NOT_APPLICABLE`): Voucher không áp dụng cho giỏ hàng này.
- **HTTP 409 Conflict** (`4202 LOYALTY_POLICY_UNAVAILABLE`): Chưa cấu hình chính sách điểm.
- **HTTP 409 Conflict** (`4203 LOYALTY_POLICY_DISABLED`): Chính sách đổi điểm đang tắt.
- **HTTP 409 Conflict** (`4204 INSUFFICIENT_POINTS`): Số điểm yêu cầu vượt quá mức cho phép hiện tại.
- **HTTP 409 Conflict** (`4208 LOYALTY_STATE_CONFLICT`): Trạng thái điểm đã thay đổi. Tải lại và thử lại.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.

---

## 15. Xuất CSV đơn hàng (FR-36)

- **Endpoint:** `GET /api/v1/admin/csv/orders`
- **Quyền hạn:** `hasAuthority('PERM_DATA_EXPORT') and hasAuthority('PERM_ORDER_VIEW')`
- **Mô tả:** Xuất CSV toàn bộ đơn hàng khớp bộ lọc của `GET /api/v1/orders` (mục 8), **mỗi dòng một đơn**, không chỉ trang hiện tại. Chỉ ADMIN/STAFF; đơn đã xóa mềm không được xuất. Tệp UTF-8 **có BOM**, phân tách bằng **dấu phẩy**, CRLF, quote RFC 4180; header tiếng Việt. Tối đa **50.000 dòng**.

> Tệp chứa **dữ liệu cá nhân** của khách hàng (tên, số điện thoại, địa chỉ giao hàng). Không lưu tệp trên máy chủ; FE hiển thị xác nhận trước khi tải và tên tệp không chứa dữ liệu cá nhân.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `status` | OrderStatus | Không | `DRAFT`, `PENDING`, `CONFIRMED`, `PACKING`, `SHIPPING`, `COMPLETED`, `CANCELLED`, `RETURNED` |
| `orderCode` | String | Không | Mã đơn, tối đa 50 ký tự |
| `customerPhone` | String | Không | Một phần số điện thoại, tối đa 20 ký tự |
| `keyword` | String | Không | Mã đơn, tên khách hoặc số điện thoại; tối đa 100 ký tự |
| `startDate` | LocalDate | Không | `YYYY-MM-DD`, tính từ 00:00 ngày đó |
| `endDate` | LocalDate | Không | `YYYY-MM-DD`, gồm cả ngày đó; điều kiện nửa mở `< endDate + 1 ngày 00:00` |

### Response Thành công (HTTP 200 OK)
- `Content-Type: text/csv; charset=UTF-8`
- `Content-Disposition: attachment; filename="don-hang-YYYY-MM-DD.csv"`
- `Cache-Control: no-store`
- `X-Export-Rows`: số dòng; `X-Content-Type-Options: nosniff`

| Cột |
| :--- |
| `Mã đơn`, `Ngày tạo`, `Trạng thái`, `Trạng thái thanh toán`, `Phương thức thanh toán` |
| `Tên khách hàng`, `Số điện thoại`, `Địa chỉ giao hàng` |
| `Tạm tính`, `Giảm giá`, `Giảm giá điểm`, `Phí vận chuyển`, `Tổng cộng` |
| `Mã voucher`, `Điểm nhận`, `Điểm dùng` |

- `Ngày tạo` theo `dd/MM/yyyy HH:mm` (giờ Việt Nam); tiền là số nguyên, **không** dấu phân cách nghìn; trạng thái và phương thức thanh toán bằng nhãn tiếng Việt.
- `Trạng thái thanh toán` = `Đã thanh toán` khi có hóa đơn `PAID`, ngược lại `Chưa thanh toán` (cùng quy tắc với danh sách đơn).
- Ô văn bản bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc CR được thêm tiền tố `'`; ô số giữ nguyên dạng số.
- Dòng được ghi theo lô 500, sắp xếp theo mã đơn tăng dần; mỗi lô đọc khách hàng và hóa đơn bằng một truy vấn, không N+1.

### Response Lỗi thường gặp
- **HTTP 400 Bad Request** (`400 INVALID_REQUEST`): Dữ liệu yêu cầu không hợp lệ.
- **HTTP 403 Forbidden:** Không thỏa biểu thức quyền hạn.
- Thông điệp tùy ngữ cảnh hoặc lỗi kiểm tra trường có thể thay thế thông điệp mặc định ở trên.
