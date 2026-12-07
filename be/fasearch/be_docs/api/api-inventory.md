# TÀI LIỆU API: MODULE INVENTORY (QUẢN LÝ KHO HÀNG & TỒN KHO)

Module `inventory` quản lý số lượng tồn kho theo từng mã biến thể SKU, quy trình nhập kho từ nhà cung cấp, xuất kho và kiểm kê quét mã vạch. Hệ thống quản lý một kho với một số dư cho mỗi SKU. Toàn bộ endpoint yêu cầu Header `Authorization: Bearer <token>` và chỉ dành cho `ADMIN`, `STAFF (Quản lý)`.

---

## 1. Tra cứu tồn kho khả dụng (FR-29)

- **Endpoint:** `GET /api/v1/inventory/stock`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Xem số lượng tồn kho thực tế, số lượng đang bị tạm giữ bởi các đơn hàng trực tuyến và tồn kho khả dụng để bán. Các bộ lọc văn bản không phân biệt hoa/thường và dấu tiếng Việt (kể cả `đ`), được chuẩn hóa rồi cắt còn tối đa 100 ký tự; `%` và `_` do người dùng nhập được hiểu là ký tự thường.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi/trang (mặc định: `10`) |
| `sort` | String | Không | Mặc định `id,desc`. Chỉ cho phép `id`, `availableStock`, `physicalStock`, `reservedStock`, `minThreshold` (trường khác bị bỏ qua và rơi về `id,desc`). Dùng `availableStock,asc` hoặc `availableStock,desc` để sắp theo tồn khả dụng. Có thể thêm `sort=id,desc` để phân thứ tự khi bằng nhau. |
| `sku` | String | Không | Mã SKU (số nguyên, khớp chính xác) hoặc một phần mã vạch |
| `productName` | String | Không | Tìm theo tên sản phẩm (không phân biệt hoa/thường và dấu tiếng Việt) |
| `keyword` | String | Không | Từ khóa chung: SKU id, tên sản phẩm, mã vạch, màu sắc, kích cỡ. Chuẩn hóa rồi cắt còn tối đa 100 ký tự |
| `status` | String | Không | `OUT_OF_STOCK` nếu khả dụng ≤ 0. `LOW_STOCK` nếu 0 < khả dụng ≤ ngưỡng. `HEALTHY` nếu khả dụng > ngưỡng. `ATTENTION` gồm hết hàng và sắp hết. Bỏ qua để xem tất cả. |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Tra cứu tồn kho thành công",
  "result": {
    "content": [
      {
        "skuId": 101,
        "productId": 1,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "physicalStock": 30,
        "reservedStock": 5,
        "availableStock": 25,
        "minThreshold": 10,
        "productStatus": "ACTIVE",
        "activeAlertCount": 3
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

- `productStatus`: trạng thái kinh doanh của sản phẩm chủ (`DRAFT` | `ACTIVE` | `OUT_OF_STOCK` | `DISCONTINUED`), chỉ đọc, lấy từ cùng bản ghi sản phẩm đã dùng cho `productName` nên không thêm truy vấn theo dòng; chỉ có trên endpoint tồn kho `ADMIN`/`STAFF`, endpoint khách hàng không thay đổi.
- `activeAlertCount`: số lượt đăng ký thông báo có hàng đang ở trạng thái `ACTIVE` (chưa hết hạn 90 ngày) của SKU đó — tín hiệu nhu cầu cho nhân viên có quyền `PERM_INVENTORY_VIEW` (trả về trong `/inventory/stock`, `/inventory/stock/{skuId}`, `/inventory/stock-summary`, và trên `VariantRes` khi người gọi có quyền `PERM_INVENTORY_VIEW`).

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.

---

## 2. Tổng quan tồn kho (FR-29)

- **Endpoint:** `GET /api/v1/inventory/stock-summary`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Số liệu tổng hợp toàn hệ thống cho màn hình tổng quan (đếm bằng truy vấn tổng hợp) kèm danh sách SKU ngoại lệ có giới hạn. `outOfStock`: khả dụng ≤ 0; `lowStock`: 0 < khả dụng ≤ `minThreshold`; `healthyStock`: khả dụng > `minThreshold`. Mọi tổng (và danh sách ngoại lệ) **loại dòng tồn của SKU đã xóa mềm và của SKU thuộc sản phẩm đã xóa mềm**, nên số tổng luôn khớp với danh sách tồn kho nhìn thấy được.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `limit` | Integer | Không | Số SKU ngoại lệ tối đa trả về, `1` - `50` (mặc định: `20`) |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Tổng quan tồn kho thành công",
  "result": {
    "totalSkus": 120,
    "outOfStock": 3,
    "lowStock": 9,
    "healthyStock": 108,
    "physicalTotal": 2400,
    "reservedTotal": 35,
    "availableTotal": 2365,
    "exceptionsTotal": 12,
    "limit": 20,
    "generatedAt": "2026-11-05T09:00:00",
    "exceptions": [
      {
        "skuId": 105,
        "productId": 3,
        "productName": "Quần Jean Slim Fit Xanh",
        "color": "Xanh nhạt",
        "size": "32",
        "barcode": "893850123405",
        "physicalStock": 3,
        "reservedStock": 0,
        "availableStock": 3,
        "minThreshold": 10,
        "productStatus": "ACTIVE"
      }
    ]
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

- `exceptions` sắp xếp `availableStock` tăng dần rồi `skuId`; `exceptionsTotal` là tổng thật (hết hàng + thấp).

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `INVALID_REQUEST` — thông điệp mặc định: "Dữ liệu yêu cầu không hợp lệ."; khi `limit` ngoài khoảng `1` - `50`, thông điệp trả về: "Giới hạn không hợp lệ (1-50)."

---

## 3. Tra cứu tồn kho theo SKU (FR-29)

- **Endpoint:** `GET /api/v1/inventory/stock/{skuId}`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Tra cứu tồn kho theo SKU. Nếu SKU chưa có bản ghi kho, API trả tồn vật lý, tạm giữ và khả dụng bằng `0`, với ngưỡng mặc định `10`. GET chỉ đọc dữ liệu. Giao dịch nhập kho, duyệt kiểm kê hoặc cập nhật ngưỡng có thể khởi tạo bản ghi kho. `balanceVersion` tăng khi tồn vật lý, tồn tạm giữ, tồn khả dụng hoặc trạng thái xóa thay đổi. Phiên bản bằng `0` nếu SKU chưa có bản ghi kho.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `skuId` | Long | Có | ID biến thể (SKU) |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy thông tin tồn kho SKU thành công",
  "result": {
    "skuId": 101,
    "productId": 1,
    "productName": "Áo sơ mi Oxford kẻ sọc",
    "color": "Xanh dương",
    "size": "L",
    "barcode": "893850123401",
    "balanceVersion": 3,
    "physicalStock": 30,
    "reservedStock": 5,
    "availableStock": 25,
    "minThreshold": 10,
    "productStatus": "ACTIVE"
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `VARIANT_NOT_FOUND` — "Không tìm thấy SKU."

---

## 4. Lập phiếu nhập kho từ Nhà cung cấp (FR-30)

- **Endpoint:** `POST /api/v1/inventory/import-receipts`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần `INVENTORY_VIEW` và `INVENTORY_RECEIPT_CREATE`
- **Mô tả:** Tạo phiếu nhập và cộng tồn vật lý trong cùng giao dịch. Số lượng tạm giữ được bảo toàn. API khóa các bản ghi kho theo thứ tự mã SKU tăng dần. Mã phiếu dùng bộ đếm theo ngày với định dạng `NK-YYYYMMDD-NNN`.

### Gửi lại yêu cầu tạo phiếu

Gửi header `Idempotency-Key` với một UUID mới cho mỗi phiếu nhập hoặc xuất. Nếu mất phản hồi, gửi lại cùng UUID và nội dung, gồm thứ tự các dòng. API trả `201` với `receiptId` và `receiptCode` của phiếu đã ghi. Nếu dùng lại UUID với nội dung khác cho cùng loại phiếu, API trả `409 DATA_CONFLICT`. Yêu cầu có UUID sai định dạng trả `400`. Yêu cầu thiếu header tiếp tục tạo một phiếu mới sau mỗi lần ghi thành công.

### Request Body
```json
{
  "supplierName": "Xưởng may Gia Định",
  "note": "Nhập lô hàng thu đông đợt 1",
  "items": [
    {
      "skuId": 101,
      "quantity": 50,
      "importPrice": 180000.00
    },
    {
      "skuId": 102,
      "quantity": 30,
      "importPrice": 180000.00
    }
  ]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `supplierName` | String | Có | Tên nhà cung cấp, tối đa 255 ký tự |
| `note` | String | Không | Ghi chú |
| `items` | Array | Có | Danh sách mặt hàng nhập, không rỗng |
| `items[].skuId` | Long | Có | ID biến thể (SKU) |
| `items[].quantity` | Integer | Có | Số lượng nhập (`>= 1`) |
| `items[].importPrice` | Number | Có | Đơn giá nhập (`> 0`) |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo phiếu nhập kho thành công",
  "result": {
    "receiptId": 501,
    "receiptCode": "NK-20261025-001",
    "supplierName": "Xưởng may Gia Định",
    "note": "Nhập lô hàng thu đông đợt 1",
    "totalItems": 2,
    "totalQuantity": 80,
    "totalAmount": 14400000.00,
    "status": "COMPLETED",
    "createdAt": "2026-10-25T15:30:00",
    "items": [
      {
        "id": 1,
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "quantity": 50,
        "importPrice": 180000.00,
        "subTotal": 9000000.00
      }
    ]
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `INVALID_RECEIPT_ITEM` — "Phiếu phải có ít nhất một dòng hợp lệ."; kiểm tra Request Body thất bại trả "Dữ liệu không hợp lệ." cùng chi tiết trường.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.
- **HTTP 404 Not Found:** `VARIANT_NOT_FOUND` — "Không tìm thấy SKU."

---

## 5. Xem danh sách phiếu nhập kho (FR-30)

- **Endpoint:** `GET /api/v1/inventory/import-receipts`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Danh sách phiếu nhập kho có phân trang và bộ lọc.

Khi [xuất bản bản nháp tạo sản phẩm mới](api-publish.md#8-xuất-bản-bản-nháp) với tồn đầu kỳ dương, hệ thống ghi một phiếu `COMPLETED` có `supplierName` là `Tồn đầu kỳ`. Trường `note` ghi ID sản phẩm và ID bản nháp. Phiếu chỉ chứa các SKU có số lượng dương, với `importPrice` bằng 0. Báo cáo luân chuyển kho tính số lượng từ phiếu này theo ngày ghi phiếu. API tạo phiếu từ nhà cung cấp vẫn yêu cầu đơn giá nhập dương.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi/trang (mặc định: `10`) |
| `sort` | String | Không | Tiêu chí sắp xếp (mặc định `id,desc`). Cho phép `id`, `receiptCode`, `createdAt`, `totalQuantity`, `totalAmount`, `status`; tài khoản demo chỉ sắp theo `id`, `createdAt` |
| `receiptCode` | String | Không | Tìm theo mã phiếu |
| `supplierName` | String | Không | Tìm theo nhà cung cấp |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách phiếu nhập kho thành công",
  "result": {
    "content": [
      {
        "receiptId": 501,
        "receiptCode": "NK-20261025-001",
        "supplierName": "Xưởng may Gia Định",
        "totalItems": 2,
        "totalQuantity": 80,
        "totalAmount": 14400000.00,
        "status": "COMPLETED",
        "createdAt": "2026-10-25T15:30:00"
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

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.

---

## 6. Xem chi tiết phiếu nhập kho (FR-30)

- **Endpoint:** `GET /api/v1/inventory/import-receipts/{id}`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Chi tiết một phiếu nhập kho kèm các dòng hàng; cùng dạng `result` như mục 4. Phiên demo nhận `note: null`.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID phiếu |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy chi tiết phiếu nhập kho thành công",
  "result": {
    "receiptId": 501,
    "receiptCode": "NK-20261025-001",
    "supplierName": "Xưởng may Gia Định",
    "note": "Nhập lô hàng thu đông đợt 1",
    "totalItems": 2,
    "totalQuantity": 80,
    "totalAmount": 14400000.00,
    "status": "COMPLETED",
    "createdAt": "2026-10-25T15:30:00",
    "items": []
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `RECEIPT_NOT_FOUND` — "Không tìm thấy phiếu nhập kho."

---

## 7. Lập phiếu xuất kho (FR-31)

- **Endpoint:** `POST /api/v1/inventory/export-receipts`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần `INVENTORY_VIEW` và `INVENTORY_RECEIPT_CREATE`
- **Mô tả:** Tạo phiếu xuất và trừ tồn vật lý trong cùng giao dịch. API khóa các bản ghi kho theo thứ tự mã SKU tăng dần rồi so sánh tổng số lượng yêu cầu cho từng SKU với tồn khả dụng. Số lượng tạm giữ được bảo toàn. Mã phiếu dùng bộ đếm theo ngày với định dạng `XK-YYYYMMDD-NNN`.

`TRANSFER` là phiếu xuất điều chuyển. Giao dịch chỉ trừ số dư của kho hiện tại và không tạo giao dịch tại nơi nhận.

Header `Idempotency-Key` áp dụng theo [quy tắc gửi lại yêu cầu tạo phiếu](#gửi-lại-yêu-cầu-tạo-phiếu).

### Request Body
```json
{
  "exportType": "DAMAGED",
  "note": "Xuất hủy 2 áo bị rách chỉ trong quá trình vận chuyển",
  "items": [
    {
      "skuId": 101,
      "quantity": 2,
      "reason": "Rách đường may vai"
    }
  ]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `exportType` | String | Có | `DAMAGED`, `TRANSFER` (xuất điều chuyển), `OTHER` |
| `note` | String | Không | Ghi chú |
| `items` | Array | Có | Danh sách mặt hàng xuất, không rỗng |
| `items[].skuId` | Long | Có | ID biến thể (SKU) |
| `items[].quantity` | Integer | Có | Số lượng xuất (`>= 1`) |
| `items[].reason` | String | Không | Lý do, tối đa 255 ký tự |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo phiếu xuất kho thành công",
  "result": {
    "receiptId": 601,
    "receiptCode": "XK-20261025-001",
    "exportType": "DAMAGED",
    "note": "Xuất hủy 2 áo bị rách chỉ trong quá trình vận chuyển",
    "totalItems": 1,
    "totalQuantity": 2,
    "status": "COMPLETED",
    "createdAt": "2026-10-25T15:30:00",
    "items": [
      {
        "id": 1,
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "quantity": 2,
        "reason": "Rách đường may vai"
      }
    ]
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `INVALID_RECEIPT_ITEM` — "Phiếu phải có ít nhất một dòng hợp lệ."; `INSUFFICIENT_STOCK` — "Không đủ tồn kho cho SKU đã chọn."; kiểm tra Request Body thất bại trả "Dữ liệu không hợp lệ." cùng chi tiết trường.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.
- **HTTP 404 Not Found:** `VARIANT_NOT_FOUND` — "Không tìm thấy SKU."

---

## 8. Xem danh sách phiếu xuất kho (FR-31)

- **Endpoint:** `GET /api/v1/inventory/export-receipts`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Danh sách phiếu xuất kho có phân trang và bộ lọc.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi/trang (mặc định: `10`) |
| `sort` | String | Không | Tiêu chí sắp xếp (mặc định `id,desc`). Cho phép `id`, `receiptCode`, `createdAt`, `totalQuantity`, `exportType`, `status`; tài khoản demo chỉ sắp theo `id`, `createdAt` (chặn sắp theo `note` hoặc lý do ẩn) |
| `receiptCode` | String | Không | Tìm theo mã phiếu |
| `exportType` | String | Không | `DAMAGED`, `TRANSFER`, `OTHER` |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách phiếu xuất kho thành công",
  "result": {
    "content": [
      {
        "receiptId": 601,
        "receiptCode": "XK-20261025-001",
        "exportType": "DAMAGED",
        "totalItems": 1,
        "totalQuantity": 2,
        "status": "COMPLETED",
        "createdAt": "2026-10-25T15:30:00"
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

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.

---

## 9. Xem chi tiết phiếu xuất kho (FR-31)

- **Endpoint:** `GET /api/v1/inventory/export-receipts/{id}`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Chi tiết một phiếu xuất kho kèm các dòng hàng; cùng dạng `result` như mục 7. Phiên demo nhận `note: null` và `items[].reason: null`.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID phiếu |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy chi tiết phiếu xuất kho thành công",
  "result": {
    "receiptId": 601,
    "receiptCode": "XK-20261025-001",
    "exportType": "DAMAGED",
    "note": "Xuất hủy 2 áo bị rách chỉ trong quá trình vận chuyển",
    "totalItems": 1,
    "totalQuantity": 2,
    "status": "COMPLETED",
    "createdAt": "2026-10-25T15:30:00",
    "items": []
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `EXPORT_RECEIPT_NOT_FOUND` — "Không tìm thấy phiếu xuất kho."

---

## 10. Kiểm kê kho bằng quét mã vạch (FR-32)

- **Endpoint:** `POST /api/v1/inventory/stocktakes`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần `INVENTORY_VIEW` và `STOCKTAKE_CREATE`
- **Mô tả:** Tạo phiếu kiểm kê, ghi nhận số lượng đếm thực tế và tính chênh lệch so với tồn hệ thống. Phiếu ở trạng thái `PENDING_APPROVAL`. Tồn kho chỉ thay đổi sau khi duyệt. Mỗi SKU xuất hiện một lần trong phiếu. Khi được gửi, `balanceVersion` phải khớp phiên bản tồn tại lúc lưu, hoặc API trả `409`.

### Request Body
```json
{
  "note": "Kiểm kê định kỳ cuối tuần",
  "records": [
    {
      "skuId": 101,
      "actualCount": 28
    }
  ]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `note` | String | Không | Ghi chú |
| `records` | Array | Có | Danh sách bản ghi kiểm kê, không rỗng |
| `records[].skuId` | Long | Có | ID biến thể (SKU) |
| `records[].actualCount` | Integer | Có | Số lượng đếm thực tế (`>= 0`) |
| `records[].balanceVersion` | Long | Không | Phiên bản số dư từ tra cứu tồn kho hoặc quét mã vạch. `0` nếu SKU chưa có bản ghi kho. |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Ghi nhận phiếu kiểm kê thành công",
  "result": {
    "stocktakeId": 701,
    "stocktakeCode": "KK-20261025-001",
    "note": "Kiểm kê định kỳ cuối tuần",
    "totalDiscrepancy": 2,
    "status": "PENDING_APPROVAL",
    "version": 0,
    "snapshotVersioned": true,
    "createdAt": "2026-10-25T15:30:00",
    "discrepancies": [
      {
        "id": 1,
        "skuId": 101,
        "productName": "Áo sơ mi Oxford kẻ sọc",
        "color": "Xanh dương",
        "size": "L",
        "barcode": "893850123401",
        "systemCount": 30,
        "actualCount": 28,
        "difference": -2
      }
    ]
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `INVALID_STOCKTAKE_RECORD` — "Phiếu kiểm kê cần có ít nhất một dòng hợp lệ"; kiểm tra Request Body thất bại trả "Dữ liệu không hợp lệ." cùng chi tiết trường.
- **HTTP 404 Not Found:** `VARIANT_NOT_FOUND` — "Không tìm thấy SKU."

---

## 11. Xem danh sách phiếu kiểm kê (FR-32)

- **Endpoint:** `GET /api/v1/inventory/stocktakes`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Danh sách phiếu kiểm kê có phân trang và bộ lọc. Phiên demo nhận `note: null`.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi/trang (mặc định: `10`) |
| `sort` | String | Không | Tiêu chí sắp xếp (mặc định `id,desc`). Cho phép `id`, `stocktakeCode`, `createdAt`, `totalDiscrepancy`, `status`; tài khoản demo chỉ sắp theo `id`, `createdAt` (chặn sắp theo `note` hoặc `decisionReason`) |
| `stocktakeCode` | String | Không | Tìm theo mã phiếu |
| `status` | String | Không | `PENDING_APPROVAL`, `RECONCILED`, `CANCELLED` |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách phiếu kiểm kê thành công",
  "result": {
    "content": [
      {
        "stocktakeId": 701,
        "stocktakeCode": "KK-20261025-001",
        "note": "Kiểm kê định kỳ cuối tuần",
        "totalItems": 1,
        "totalDiscrepancy": 1,
        "status": "PENDING_APPROVAL",
        "createdAt": "2026-10-25T15:30:00"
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

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.

---

## 12. Xem chi tiết phiếu kiểm kê (FR-32)

- **Endpoint:** `GET /api/v1/inventory/stocktakes/{id}`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `INVENTORY_VIEW`
- **Mô tả:** Chi tiết một phiếu kiểm kê kèm các dòng chênh lệch; cùng dạng `result` như mục 10. Phiên demo nhận `note` và `decisionReason` là `null`.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | ID phiếu |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy chi tiết phiếu kiểm kê thành công",
  "result": {
    "stocktakeId": 701,
    "stocktakeCode": "KK-20261025-001",
    "note": "Kiểm kê định kỳ cuối tuần",
    "totalDiscrepancy": 1,
    "status": "PENDING_APPROVAL",
    "version": 0,
    "snapshotVersioned": true,
    "createdAt": "2026-10-25T15:30:00",
    "discrepancies": []
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `STOCKTAKE_NOT_FOUND` — "Không tìm thấy phiếu kiểm kê"

---

## 13. Xuất CSV tồn kho (FR-29)

- **Endpoint:** `GET /api/v1/admin/csv/stock`
- **Quyền hạn:** `ADMIN`, `STAFF (Quản lý)` — Quản lý cần quyền `DATA_EXPORT` và `INVENTORY_VIEW`
- **Mô tả:** Xuất CSV toàn bộ dòng tồn kho khớp bộ lọc của `GET /api/v1/inventory/stock` (mục 1), không chỉ trang hiện tại. Tồn của SKU hoặc sản phẩm đã xóa mềm không được xuất. Tệp UTF-8 **có BOM**, phân tách bằng **dấu phẩy**, CRLF, quote RFC 4180; header tiếng Việt. Tối đa **50.000 dòng**; vượt giới hạn trả lỗi và không tạo tệp.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `sku` | String | Không | Mã SKU (số nguyên) hoặc một phần mã vạch, chuẩn hóa rồi cắt còn tối đa 100 ký tự |
| `productName` | String | Không | Tên sản phẩm, chuẩn hóa rồi cắt còn tối đa 100 ký tự |
| `keyword` | String | Không | Từ khóa chung: SKU id, tên sản phẩm, mã vạch, màu, cỡ; chuẩn hóa rồi cắt còn tối đa 100 ký tự |
| `status` | String | Không | Giống bộ lọc trạng thái ở mục 1. |

### Response Thành công (HTTP 200 OK)
- `Content-Type: text/csv; charset=UTF-8`
- `Content-Disposition: attachment; filename="ton-kho-YYYY-MM-DD.csv"`
- `Cache-Control: no-store`
- `X-Export-Rows: <số dòng>`
- `X-Content-Type-Options: nosniff`

| Cột | Nguồn |
| :--- | :--- |
| `Mã SKU`, `Màu`, `Cỡ`, `Mã vạch` | SKU |
| `Mã sản phẩm`, `Tên sản phẩm`, `Trạng thái sản phẩm` | Sản phẩm |
| `Tồn vật lý`, `Tồn tạm giữ`, `Tồn khả dụng`, `Ngưỡng tối thiểu`, `Cập nhật lúc` | Dòng tồn kho |

- `Cập nhật lúc` theo `dd/MM/yyyy HH:mm` (giờ Việt Nam); số lượng là số nguyên, không dấu phân cách nghìn; trạng thái bằng nhãn tiếng Việt.
- Ô văn bản bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc CR được thêm tiền tố `'`; ô số giữ nguyên dạng số.
- Dòng được ghi theo lô 500, sắp xếp theo mã dòng tồn kho tăng dần; mỗi lô đọc SKU và sản phẩm bằng một truy vấn, không N+1.

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `INVALID_REQUEST` — thông điệp mặc định: "Dữ liệu yêu cầu không hợp lệ."; khi vượt 50.000 dòng, thông điệp trả về: "Tập dữ liệu có <số dòng> dòng, vượt giới hạn xuất 50000 dòng. Hãy thu hẹp bộ lọc rồi thử lại."
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Vai trò `CUSTOMER` không có quyền.

> Tệp luôn dùng **dấu phẩy** làm phân tách (Excel vi-VN có thể mặc định `;`, cần chỉ định dấu phẩy khi mở).

---

## 14. Duyệt hoặc từ chối phiếu kiểm kê (FR-33)

- **Endpoint:** `POST /api/v1/inventory/stocktakes/{id}/decision`
- **Quyền hạn:** `ADMIN` hoặc `STAFF` có cả `INVENTORY_VIEW` và `INVENTORY_RECONCILE`. Quản trị viên cấp quyền đối soát cho Quản lý.
- **Mô tả:** Xử lý phiếu `PENDING_APPROVAL` theo phiên bản đã đọc từ chi tiết phiếu. `APPROVE` đặt tồn vật lý bằng số đếm, giữ nguyên số tạm giữ và chuyển phiếu sang `RECONCILED`. API khóa phiếu trước, rồi khóa các SKU theo ID tăng dần. Toàn bộ dòng và trạng thái phiếu được ghi trong một giao dịch. `REJECT` chuyển sang `CANCELLED` và giữ nguyên tồn kho.

### Request Body

```json
{
  "decision": "APPROVE",
  "version": 0
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `decision` | String | Có | `APPROVE` hoặc `REJECT` |
| `version` | Long | Có | Phiên bản phiếu từ API chi tiết |
| `reason` | String | Khi từ chối | Lý do, tối đa 1.000 ký tự |

### Response Thành công (HTTP 200 OK)

`result` là chi tiết phiếu sau xử lý. `version` tăng sau khi xử lý và `decidedAt` ghi thời điểm quyết định. `decisionReason` có khi đã ghi lý do và phiên hiện tại có quyền xem thông tin nghiệp vụ. `snapshotVersioned` cho biết các dòng có phiên bản số dư đã lưu.

### Response Lỗi thường gặp

- **HTTP 400 Bad Request:** Dữ liệu không hợp lệ hoặc thiếu lý do từ chối.
- **HTTP 404 Not Found:** Không tìm thấy phiếu.
- **HTTP 409 Conflict:** Phiếu đã xử lý hoặc phiên bản phiếu không còn khớp. Tải lại phiếu để xem kết quả.
- **HTTP 409 Conflict:** Số dư thay đổi sau khi lập phiếu, thiếu phiên bản số dư trên phiếu cũ, hoặc số đếm thấp hơn số tạm giữ. Kiểm đếm lại và lập phiếu mới. Phiếu cũ có thể được từ chối với lý do.

---

## 15. Đảo phiếu nhập hoặc xuất (FR-30, FR-31)

- **Endpoints:** `POST /api/v1/inventory/import-receipts/{id}/reversal` và `POST /api/v1/inventory/export-receipts/{id}/reversal`
- **Quyền hạn:** `ADMIN` hoặc `STAFF` có cả `INVENTORY_VIEW` và `INVENTORY_RECONCILE`.
- **Mô tả:** Tạo một phiếu đối ứng có số lượng tương đương theo từng SKU. Đảo phiếu nhập tạo phiếu xuất `OTHER` và trừ tồn khả dụng. Đảo phiếu xuất tạo phiếu nhập, cộng lại tồn với đơn giá và tổng tiền bằng 0. API khóa phiếu gốc, rồi khóa các SKU theo ID tăng dần. Phiếu gốc giữ trạng thái và nội dung đã ghi.

### Request Body

```json
{
  "reason": "Ghi nhầm chứng từ"
}
```

`reason` bắt buộc và dài tối đa 1.000 ký tự.

### Response Thành công (HTTP 200 OK)

`result` là chi tiết phiếu đối ứng. Gửi lại yêu cầu cho cùng phiếu gốc trả phiếu đối ứng đã ghi. Phiếu đối ứng trỏ về nguồn bằng `reversesImportId` hoặc `reversesExportId`. Chi tiết phiếu gốc có `reversalReceiptId` sau khi đảo. `reversible` cho biết phiếu đủ điều kiện về loại, trạng thái, dòng hàng và liên kết. Số dư được kiểm tra khi đảo. Nhật ký ghi một bản ghi `CREATE` cho mỗi phiếu đối ứng kèm liên kết `reverses_import_id` / `reverses_export_id`. Phiên demo ẩn lý do đảo.

### Response Lỗi thường gặp

- **HTTP 400 Bad Request:** Dữ liệu không hợp lệ hoặc lượng khả dụng không đủ để đảo phiếu nhập. Tồn và phiếu giữ nguyên khi giao dịch thất bại.
- **HTTP 404 Not Found:** Không tìm thấy phiếu hoặc SKU liên quan.
- **HTTP 409 Conflict:** Phiếu nguồn chưa hoàn tất, dòng hàng thiếu hoặc sai tổng, phiếu nguồn là phiếu đối ứng, phiếu chỉ ghi nhận hàng trả hỏng và chưa từng trừ tồn, hoặc phiếu đối ứng đã bị xóa mềm (`DATA_CONFLICT`: `"Phiếu đối ứng đã bị xóa."`; khi đó phiếu nguồn trả `reversible: false` và `reversalReceiptId: null`).

---

## 16. Cập nhật ngưỡng tồn kho (FR-29)

- **Endpoint:** `POST /api/v1/inventory/stock/{skuId}/threshold`
- **Quyền hạn:** `ADMIN` hoặc `STAFF` có cả `INVENTORY_VIEW` và `INVENTORY_RECONCILE`.
- **Mô tả:** Khóa số dư của SKU và đổi ngưỡng với điều kiện giá trị đang lưu khớp `expectedThreshold`. Tồn vật lý, tạm giữ và khả dụng giữ nguyên. Nhật ký ghi giá trị ngưỡng trước và sau thay đổi.

### Request Body

```json
{
  "minThreshold": 4,
  "expectedThreshold": 10
}
```

Cả hai trường bắt buộc và là số nguyên không âm.

### Response Thành công (HTTP 200 OK)

`result` là chi tiết tồn kho với ngưỡng mới.

### Response Lỗi thường gặp

- **HTTP 400 Bad Request:** Giá trị ngưỡng không hợp lệ.
- **HTTP 404 Not Found:** Không tìm thấy SKU đang hoạt động.
- **HTTP 409 Conflict:** Ngưỡng đã thay đổi. Tải lại tồn kho trước khi gửi lại.

---

## 17. Đường dẫn kho quản trị

| Đường dẫn cũ | Trang hiện tại |
| :--- | :--- |
| `/kenh-ban/kho`, `/kenh-ban/ton-kho` | `/quan-tri/ton-kho` |
| `/kenh-ban/nhap-kho` | `/quan-tri/phieu-nhap` |
| `/kenh-ban/kiem-ke` | `/quan-tri/kiem-ke` |
| `/kenh-ban/chuyen-kho` | `/quan-tri/phieu-xuat?exportType=TRANSFER` |
| `/kenh-ban/chung-tu` | `/quan-tri/ton-kho/chung-tu` |
| `/kenh-ban/canh-bao` | `/quan-tri/ton-kho?status=ATTENTION&sort=AVAILABLE_ASC` |

Các trang trên cần `INVENTORY_VIEW`. Quy trình đang dùng một kho. Danh sách cần chú ý phản ánh số dư hiện tại.
