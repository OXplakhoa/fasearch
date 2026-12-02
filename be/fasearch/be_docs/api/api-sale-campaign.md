# TÀI LIỆU API: MODULE SALE CAMPAIGN (CHIẾN DỊCH GIẢM GIÁ)

Module `sale` quản lý các chiến dịch giảm giá có thời hạn (ví dụ Black Friday 2026): mỗi chiến dịch có tên tiếng Việt / tiếng Anh, thời gian bắt đầu - kết thúc, và danh sách sản phẩm với giá khuyến mãi (giá cố định hoặc phần trăm giảm) cùng số suất giới hạn tùy chọn. Bảng dữ liệu `sale_campaign`, `sale_campaign_item` và cột `ct_don_hang.sale_item_id` được tạo ở migration `V37__sale_campaigns.sql`, kèm dữ liệu mẫu `black-friday-2026`. API đọc lịch hiện hành từ `sale_campaign`. Trên candidate, chiến dịch kết thúc ngày 04/12/2026 lúc 23:59 giờ Việt Nam.

Trong `ApiResponse`, các trường `null` được bỏ khỏi JSON. Thời gian trả về dạng ISO 8601 có múi giờ `+07:00`.

## Quy tắc giá (thực thi ở server)

- Sản phẩm được giảm giá khi chiến dịch đang bật, chưa lưu trữ và `startsAt <= now < endsAt`. Mục phải ở trạng thái `ACTIVE` và còn đủ số suất cho số lượng mua nếu có giới hạn. Ngược lại áp dụng giá thường. Hết suất, ngoài thời gian hoặc chiến dịch tắt đều rơi về giá thường; không chặn mua.
- Giá khuyến mãi áp dụng trên giá gốc của sản phẩm; phụ thu biến thể (`additionalPrice`) được cộng thêm như bình thường và không giảm. Phần trăm giảm được làm tròn đến 1.000 đồng.
- Giỏ hàng, báo giá, đặt hàng và đơn hàng dùng cùng một bộ tính giá. Voucher, điểm thưởng và phí vận chuyển áp dụng tiếp trên giá đã giảm theo quy tắc hiện có; thanh toán VNPay / Stripe thu đúng `totalAmount` của đơn.
- Số suất được trừ nguyên tử (`sold + qty <= quota`) trong giao dịch đặt hàng; nếu suất bị đơn khác lấy mất giữa lúc báo giá và đặt hàng, API trả HTTP 409 `QUOTE_CHANGED` (4107). Đơn bị hủy hoàn lại suất đã trừ. Số lượng các biến thể cùng sản phẩm được cộng chung khi kiểm tra suất.
- Nếu một sản phẩm thuộc nhiều chiến dịch đang diễn ra, giá thấp nhất được dùng.
- Bán tại quầy (POS) dùng cùng giá chiến dịch và cùng số suất với bán online: nháp POS và báo giá POS (`POST /api/v1/orders/pos/{orderId}/quote`) tính giá theo trạng thái chiến dịch tại thời điểm gọi; suất chỉ được trừ khi thu tiền (`POST /api/v1/payments/process`), không trừ ở nháp hay báo giá (nháp không giữ hàng). Nếu giá hoặc suất đã đổi so với báo giá (chiến dịch kết thúc, suất bị đơn khác lấy) thì thu tiền trả HTTP 409 `QUOTE_CHANGED` (4107), đơn vẫn là `DRAFT` và không thay đổi gì; thu ngân báo giá lại. Hủy nháp POS không hoàn suất (chưa trừ).
- Trang chiến dịch công khai (`GET /api/v1/sale-campaigns/{slug}/products`) chỉ gắn giá khuyến mãi khi `status = LIVE`. Khi `UPCOMING` hoặc `ENDED`, sản phẩm vẫn được liệt kê nhưng không có các trường `salePrice`, `salePercent`, `saleEndsAt`, `saleQuota`, `saleRemaining`, `saleCampaignSlug`, `saleSoldOut`; `price` là giá thường.

---

## 1. Danh sách chiến dịch đang diễn ra hoặc sắp diễn ra

- **Endpoint:** `GET /api/v1/sale-campaigns`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Chiến dịch đang bật, chưa lưu trữ và chưa kết thúc, theo thời gian bắt đầu tăng dần.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách chiến dịch khuyến mãi thành công",
  "result": [
    {
      "id": 1,
      "slug": "black-friday-2026",
      "name": "Black Friday 2026",
      "nameEn": "Black Friday 2026",
      "description": "Giá sâu trong 11 ngày: một số mẫu chỉ có số suất giới hạn.",
      "descriptionEn": "Deep prices for 11 days, with a limited number of units on selected pieces.",
      "startsAt": "2026-11-20T00:00:00+07:00",
      "endsAt": "2026-12-04T23:59:00+07:00",
      "active": true,
      "status": "LIVE",
      "serverTime": "2026-11-25T09:00:00+07:00",
      "productCount": 33,
      "maxPercent": 50
    }
  ],
  "timestamp": "2026-11-25T09:00:00"
}
```

`status` là `UPCOMING`, `LIVE` hoặc `ENDED` (cửa sổ nửa mở `[startsAt, endsAt)`); `serverTime` giúp trình duyệt hiệu chỉnh đồng hồ đếm ngược; `productCount` chỉ đếm sản phẩm đã xuất bản; `maxPercent` là mức giảm cao nhất (Integer). Chiến dịch đã kết thúc không còn xuất hiện trong danh sách này.

---

## 2. Xem một chiến dịch

- **Endpoint:** `GET /api/v1/sale-campaigns/{slug}`
- **Quyền hạn:** `PUBLIC`
- **Mô tả:** Cùng cấu trúc như mục 1, thêm `categories`: danh mục có sản phẩm trong chiến dịch (`id`, `name`, `nameEn`, `count`), sắp theo số sản phẩm giảm dần.

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `RESOURCE_NOT_FOUND` (404): "Không tìm thấy chiến dịch khuyến mãi." (slug không tồn tại hoặc chiến dịch đã tắt hay lưu trữ).

---

## 3. Sản phẩm của chiến dịch

- **Endpoint:** `GET /api/v1/sale-campaigns/{slug}/products?categoryId=&page=0&size=24`
- **Quyền hạn:** `PUBLIC`
- **Mô tả:** Sản phẩm đã xuất bản của chiến dịch theo `sort_order`, lọc theo `categoryId` nếu có; `size` tối đa 60. Phần tử có cấu trúc `ProductRes` như `GET /api/v1/products` kèm các trường giá khuyến mãi (`originalPrice`, `salePrice`, `salePercent`, `saleEndsAt`, `saleQuota`, `saleRemaining`, `saleCampaignSlug`, xem [api-product.md](./api-product.md)). Khác với danh sách sản phẩm thông thường, mục đã hết suất vẫn được liệt kê với `saleSoldOut: true` và `saleRemaining: 0`. Các trường giá khuyến mãi chỉ có khi chiến dịch đang `LIVE`; trước giờ bắt đầu và sau khi kết thúc phần tử chỉ có giá thường (xem "Quy tắc giá").

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy sản phẩm khuyến mãi thành công",
  "result": {
    "content": [
      {
        "id": 4066,
        "productName": "Áo Thun Tay Dài DCxAB Pug Hug",
        "categoryId": 15,
        "categoryName": "Áo thun",
        "price": 650000.00,
        "originalPrice": 650000.00,
        "salePrice": 455000.00,
        "salePercent": 30,
        "saleEndsAt": "2026-12-04T23:59:00+07:00",
        "saleQuota": 40,
        "saleRemaining": 31,
        "saleCampaignSlug": "black-friday-2026",
        "imageUrl": "/api/v1/products/images/79cfb128-046c-5e65-ae87-a001d611e44c.jpg",
        "status": "ACTIVE",
        "publicationStatus": "PUBLISHED"
      }
    ],
    "pageNumber": 0,
    "pageSize": 24,
    "totalElements": 33,
    "totalPages": 2,
    "last": false
  },
  "timestamp": "2026-11-25T09:00:00"
}
```

---

## 4. Quản trị chiến dịch (ADMIN / STAFF)

Mọi endpoint dưới `/api/v1/admin/sale-campaigns` yêu cầu `Authorization: Bearer <accessToken>` của vai trò `ADMIN` hoặc `STAFF` (quy tắc `/api/v1/admin/**`); các endpoint đọc (`GET`) cần quyền `PRODUCT_VIEW` hoặc `PRODUCT_EDIT`, còn các thao tác ghi (`POST`, `PUT`, `DELETE`) cần quyền `PRODUCT_EDIT`, giống bộ sưu tập. Không đăng nhập trả HTTP 401; vai trò `CUSTOMER` trả HTTP 403.

| Endpoint | Mô tả |
| :--- | :--- |
| `GET /api/v1/admin/sale-campaigns` | Không tham số: tất cả chiến dịch (kể cả đã tắt), mảng. Có `page`/`size` (1 đến 100, mặc định 10), `q` (tên hoặc slug, tối đa 100 ký tự) hoặc `state` (`UPCOMING`, `LIVE`, `ENDED`, `OFF`, `ARCHIVED`): trả `PageResponse`, mới bắt đầu trước. Xem và liệt kê cần `PRODUCT_VIEW` hoặc `PRODUCT_EDIT`; ghi cần `PRODUCT_EDIT` |
| `GET /api/v1/admin/sale-campaigns/{id}/items` | Sản phẩm của chiến dịch: `itemId`, `productId`, `productName`, `price`, `salePrice` (đã tính), `percentOff`, `quota`, `sold`, `status` (`ACTIVE` / `RETIRED`) |
| `POST /api/v1/admin/sale-campaigns` | Tạo chiến dịch |
| `PUT /api/v1/admin/sale-campaigns/{id}` | Cập nhật thông tin và thời gian chiến dịch |
| `PUT /api/v1/admin/sale-campaigns/{id}/items` | Thay danh sách sản phẩm đang hoạt động; mục bị bỏ được chuyển `RETIRED`, thêm lại dùng cùng `itemId` và giữ `sold`. Mục ngừng không được định giá hoặc trừ suất. Giao dịch khóa chiến dịch trước, rồi khóa các mục theo ID tăng dần (`SELECT ... FOR UPDATE`). Nếu một đơn đã lấy suất, yêu cầu giảm `quota` dưới `sold` mới nhất trả HTTP 400 |
| `DELETE /api/v1/admin/sale-campaigns/{id}` | Lưu trữ chiến dịch nếu có `sold` hoặc đơn tham chiếu (kể cả sau hủy); đánh dấu `archived`, tắt chiến dịch và ngừng các mục. Nếu không có lịch sử thì xóa cứng. Chiến dịch lưu trữ không sửa được |

`sold` là số suất đã dùng để tính quota. Bộ đếm gồm suất đã giữ của đơn đang xử lý và giá trị mở đầu của dữ liệu mẫu V37 nếu còn.

### Request Body (POST và PUT thông tin)
```json
{
  "slug": "black-friday-2026",
  "name": "Black Friday 2026",
  "nameEn": "Black Friday 2026",
  "description": "Giá sâu trong 11 ngày.",
  "descriptionEn": "Deep prices for 11 days.",
  "startsAt": "2026-11-20T00:00:00+07:00",
  "endsAt": "2026-12-04T23:59:00+07:00",
  "active": true
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `slug` | String | Có | Chữ thường, số và dấu gạch ngang, tối đa 100 ký tự, duy nhất |
| `name`, `nameEn` | String | Có | Tên tiếng Việt / tiếng Anh, tối đa 150 ký tự |
| `description`, `descriptionEn` | String | Không | Tối đa 500 ký tự |
| `startsAt`, `endsAt` | String | Có | ISO 8601 có múi giờ; `endsAt` phải sau `startsAt` |
| `active` | Boolean | Không | Mặc định `true` |

### Request Body (PUT sản phẩm)
```json
{
  "items": [
    { "productId": 4066, "percentOff": 30, "quota": 40 },
    { "productId": 4067, "salePrice": 199000 }
  ]
}
```

Mỗi phần tử cần đúng một trong `salePrice` (> 0, phải thấp hơn giá bán khi đặt hoặc đổi) hoặc `percentOff` (1 đến 90); trang quản trị cho chọn từng dòng giữa % và giá cố định; `quota` (>= 1) bỏ trống nghĩa là không giới hạn và không được nhỏ hơn số đã bán. Tối đa 200 phần tử, `productId` không được trùng. Giá khuyến mãi không thấp hơn giá thường thì không có tác dụng.

### Response Thành công (HTTP 200 OK)
`result` là đối tượng chiến dịch như mục 1 (kèm `productCount`, `maxPercent`); `DELETE` trả `result: true`.

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Dữ liệu không hợp lệ (code `400`); `INVALID_REQUEST` (400): "Slug chiến dịch đã tồn tại.", "Thời gian kết thúc phải sau thời gian bắt đầu.", "Có sản phẩm không tồn tại.", "Số suất không được nhỏ hơn số suất đã dùng."
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Vai trò không phải `ADMIN` hoặc `STAFF`, hoặc tài khoản thiếu quyền của endpoint. Đọc cần `PRODUCT_VIEW` hoặc `PRODUCT_EDIT`. Ghi cần `PRODUCT_EDIT`.
- **HTTP 404 Not Found:** `RESOURCE_NOT_FOUND` (404): "Không tìm thấy chiến dịch khuyến mãi."

### Ghi nhật ký

Thay đổi chiến dịch (`SALE_CAMPAIGN`: slug, tên, thời gian, bật/tắt, lưu trữ) và sản phẩm (`SALE_ITEM`: giá, phần trăm, suất, trạng thái) được trigger ghi vào Nhật ký cùng giao dịch (V46, V47).

### Xác minh giá khi đặt

Hệ thống khóa chiến dịch rồi khóa các mục sale theo thứ tự ID. Sau khi có khóa, hệ thống kiểm tra thời hạn chiến dịch, giá đã báo và số suất còn lại. Nếu báo giá hết hiệu lực, yêu cầu trả HTTP 409 `QUOTE_CHANGED`.

---

## 5. VAT đã bao gồm trong giá

Giá bán đã bao gồm VAT 10%: tổng tiền không thay đổi, API chỉ cho biết phần VAT nằm trong số tiền đó: `vat = gross - gross / 1.1`, trong đó phần `gross / 1.1` làm tròn đến đồng (HALF_UP).

| Nơi trả về | Trường | Tính trên |
| :--- | :--- | :--- |
| `POST /api/v1/cart/quote` | `vatAmount` | `merchandiseAmountDue` (chưa có phí vận chuyển) |
| `POST /api/v1/orders/checkout`, `GET /api/v1/orders`, `GET /api/v1/orders/{id}` và các phản hồi đơn khác | `vatAmount` | `totalAmount` (đã gồm phí vận chuyển) |
| `POST /api/v1/payments/calculate` | `taxVat` | `finalAmount` |
| Hóa đơn (`InvoiceRes`) | `vatAmount` | `totalActualPaid` |
