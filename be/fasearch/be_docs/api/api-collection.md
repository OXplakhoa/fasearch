# TÀI LIỆU API: MODULE COLLECTION (BỘ SƯU TẬP THEO MÙA)

Module `collection` quản lý các bộ sưu tập theo mùa: một nhóm sản phẩm đã xuất bản được tuyển chọn, có tên và mô tả tiếng Việt / tiếng Anh, ảnh bìa và thứ tự hiển thị. Bảng dữ liệu `collection` và `collection_product` được tạo ở migration `V36__seasonal_collections.sql`.

Trong `ApiResponse`, các trường `null` (bao gồm `result` và `errors`) được bỏ khỏi JSON; các ví dụ thành công bên dưới phản ánh điều này. Đối tượng sản phẩm trong danh sách có cùng cấu trúc `ProductRes` với `GET /api/v1/products` ([api-product.md](./api-product.md)).

---

## 1. Xem danh sách bộ sưu tập công khai

- **Endpoint:** `GET /api/v1/collections`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Các bộ sưu tập đang hoạt động và có ít nhất một sản phẩm đã xuất bản, sắp theo `sortOrder` rồi `id`. `productCount` chỉ đếm sản phẩm đã xuất bản; `previewImages` gồm tối đa 4 ảnh đầu của bộ sưu tập.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách bộ sưu tập thành công",
  "result": [
    {
      "id": 1,
      "slug": "thu-dong-2026",
      "name": "Thu Đông 2026",
      "nameEn": "Autumn Winter 2026",
      "season": "AUTUMN_WINTER",
      "description": "Áo khoác, hoodie và quần dài cho những ngày se lạnh.",
      "descriptionEn": "Jackets, hoodies and long pants for the cooler days.",
      "heroImageUrl": "/api/v1/products/images/7c86a7b7-9b13-549e-b56f-f2f01ccc3e6e.jpg",
      "sortOrder": 1,
      "active": true,
      "productCount": 25,
      "previewImages": ["/api/v1/products/images/7c86a7b7-9b13-549e-b56f-f2f01ccc3e6e.jpg"]
    }
  ],
  "timestamp": "2026-11-25T09:00:00"
}
```

`id`, `sortOrder`, `productCount` là số; `slug`, `name`, `nameEn`, `season`, `heroImageUrl` là String; `description`, `descriptionEn`, `heroImageUrl` có thể null (bị bỏ khỏi JSON).

---

## 2. Xem một bộ sưu tập

- **Endpoint:** `GET /api/v1/collections/{slug}`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Trả một bộ sưu tập đang hoạt động theo `slug`, cùng cấu trúc phần tử như mục 1.

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `RESOURCE_NOT_FOUND` (404): "Không tìm thấy bộ sưu tập." (slug không tồn tại hoặc bộ sưu tập đã tắt).

---

## 3. Xem sản phẩm của bộ sưu tập

- **Endpoint:** `GET /api/v1/collections/{slug}/products?page=0&size=24`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Sản phẩm đã xuất bản và chưa xóa của bộ sưu tập, theo thứ tự `sort_order`. `size` tối đa 60.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy sản phẩm bộ sưu tập thành công",
  "result": {
    "content": [
      {
        "id": 4066,
        "productName": "Áo Thun Tay Dài DCxAB Pug Hug",
        "categoryId": 15,
        "categoryName": "Áo thun",
        "categoryNameEn": "T-shirts",
        "price": 650000,
        "imageUrl": "/api/v1/products/images/79cfb128-046c-5e65-ae87-a001d611e44c.jpg",
        "status": "ACTIVE",
        "publicationStatus": "PUBLISHED",
        "brandId": 44,
        "brandName": "DirtyCoins",
        "brandSlug": "dirtycoins",
        "modelCode": "SRC-1078060288"
      }
    ],
    "pageNumber": 0,
    "pageSize": 24,
    "totalElements": 25,
    "totalPages": 2,
    "last": false
  },
  "timestamp": "2026-11-25T09:00:00"
}
```

### Response Lỗi thường gặp
- **HTTP 404 Not Found:** `RESOURCE_NOT_FOUND` (404): "Không tìm thấy bộ sưu tập."

---

## 4. Quản trị bộ sưu tập (ADMIN / STAFF)

Mọi endpoint dưới `/api/v1/admin/collections` yêu cầu `Authorization: Bearer <accessToken>` của vai trò `ADMIN` hoặc `STAFF` (quy tắc `/api/v1/admin/**`) và quyền `PRODUCT_EDIT`. Không đăng nhập trả HTTP 401; vai trò `CUSTOMER` trả HTTP 403.

| Endpoint | Mô tả |
| :--- | :--- |
| `GET /api/v1/admin/collections` | Tất cả bộ sưu tập (kể cả đã tắt), `productCount` chỉ đếm sản phẩm đã xuất bản |
| `GET /api/v1/admin/collections/{id}/products` | Danh sách `id` sản phẩm của bộ sưu tập theo thứ tự (`result` là mảng Long) |
| `POST /api/v1/admin/collections` | Tạo bộ sưu tập |
| `PUT /api/v1/admin/collections/{id}` | Cập nhật thông tin bộ sưu tập |
| `PUT /api/v1/admin/collections/{id}/products` | Thay toàn bộ danh sách sản phẩm theo thứ tự gửi lên |
| `DELETE /api/v1/admin/collections/{id}` | Xóa bộ sưu tập (kèm liên kết sản phẩm, không xóa sản phẩm) |

### Request Body (POST và PUT thông tin)
```json
{
  "slug": "xuan-he-2026",
  "name": "Xuân Hè 2026",
  "nameEn": "Spring Summer 2026",
  "season": "SPRING_SUMMER",
  "description": "Áo thun, quần short và váy nhẹ cho ngày nắng.",
  "descriptionEn": "Light tees, shorts and dresses for sunny days.",
  "heroImageUrl": "/api/v1/products/images/6cfc837b-2da6-5700-8dfe-f1dc884a3ff2.jpg",
  "sortOrder": 2,
  "active": true
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `slug` | String | Có | Chữ thường, số và dấu gạch ngang, tối đa 100 ký tự, duy nhất |
| `name` | String | Có | Tên tiếng Việt, tối đa 150 ký tự |
| `nameEn` | String | Có | Tên tiếng Anh, tối đa 150 ký tự |
| `season` | String | Có | Chữ in hoa và dấu gạch dưới, ví dụ `AUTUMN_WINTER`, `SPRING_SUMMER`, `LUNAR_NEW_YEAR`, `HOLIDAY` |
| `description`, `descriptionEn` | String | Không | Mô tả, tối đa 500 ký tự |
| `heroImageUrl` | String | Không | Ảnh sản phẩm của cửa hàng, dạng `/api/v1/products/images/{tên-file}` |
| `sortOrder` | Integer | Không | Mặc định 0 |
| `active` | Boolean | Không | Mặc định `true` |

### Request Body (PUT sản phẩm)
```json
{ "productIds": [4066, 4067, 4068] }
```

`productIds` tối đa 200 phần tử; id lặp được gộp, thứ tự gửi lên là thứ tự hiển thị. Sản phẩm chưa xuất bản vẫn được lưu nhưng không hiển thị công khai.

### Response Thành công (HTTP 200 OK)
`result` là đối tượng bộ sưu tập như mục 1 (không có `previewImages`); `DELETE` trả `result: true`.

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Dữ liệu không hợp lệ (code `400`); `INVALID_REQUEST` (400): "Slug bộ sưu tập đã tồn tại." hoặc "Có sản phẩm không tồn tại."
- **HTTP 401 Unauthorized / 403 Forbidden:** Chưa đăng nhập / không phải `ADMIN` hoặc `STAFF`.
- **HTTP 404 Not Found:** `RESOURCE_NOT_FOUND` (404): "Không tìm thấy bộ sưu tập."

### Administration workflow

There is currently no collection administration page. An operator with `PRODUCT_EDIT` can maintain collections through the authenticated admin API above; product membership replacement submits the complete desired list. Assign a maintenance owner before using this workflow operationally.
