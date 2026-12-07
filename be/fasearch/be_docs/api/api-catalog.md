# TÀI LIỆU API: MODULE CATALOG (THUỘC TÍNH "AI GỢI Ý", BẢNG SIZE, BẢN DỊCH SẢN PHẨM)

Module `catalog` bổ sung ba nhóm dữ liệu cho sản phẩm: **thuộc tính** theo bộ từ điển cố định (loại sản phẩm, màu, họa tiết, phom dáng, chất liệu, cổ áo, tay áo, phong cách), **bảng size** theo thương hiệu × danh mục kèm gợi ý size, và **bản dịch** tên/mô tả sang tiếng Anh (`en`) và tiếng Nhật (`ja`). Nhãn của thuộc tính dịch bằng từ điển (VI/EN/JA), không bao giờ dịch bằng AI. Danh sách giá trị nằm ở dữ liệu seed của migration `V64` (xem `TAXONOMY.md` của lane).

Quyền hiện dùng `PERM_PRODUCT_VIEW` (xem) và `PERM_PRODUCT_EDIT` (ghi); các endpoint duyệt thuộc tính sẽ chuyển sang `PERM_CATALOG_ENRICH_REVIEW` và endpoint bản dịch sang `PERM_TRANSLATION_EDIT` khi vai trò do Owner tạo được nối vào. `ApiResponse` bỏ các trường null ở cấp envelope.

**Nguồn thuộc tính (`source`).** `AI` (hiện badge "AI gợi ý" kèm `confidence` 0–1) hoặc `MANUAL`. Giá trị `MANUAL` luôn thắng: lần chạy AI/nhập JSONL sau không bao giờ ghi đè thuộc tính đã được sửa tay hoặc duyệt, kể cả khi nhân viên xóa hết giá trị của thuộc tính đó (bảng khóa `product_attribute_locks`). Giá trị ngoài từ điển bị từ chối và ghi log.

**Hàng đợi AI (`catalog_ai_jobs`).** Sản phẩm mới xuất bản (và mọi lần sửa nội dung VI) tạo công việc `ENRICH_ATTRIBUTES` / `TRANSLATE_PRODUCT` ở trạng thái `PENDING`. Tiến trình nền gọi Gemini khi có biến môi trường `GEMINI_API_KEY` (model qua `GEMINI_MODEL`, mặc định `gemini-2.5-flash`). Không có khóa thì công việc ở lại `PENDING` kèm `lastError` giải thích; lưu sản phẩm không bao giờ thất bại vì AI.

---

## 1. Bộ lọc thuộc tính còn hàng (storefront)

- **Endpoint:** `GET /api/v1/products/attribute-facets`
- **Quyền hạn:** `PUBLIC`
- **Mô tả:** Trả các giá trị thuộc tính có ít nhất một sản phẩm `PUBLISHED`, `ACTIVE`, chưa xóa và còn tồn khả dụng (`so_luong_kha_dung > 0`). Giá trị không còn hàng không xuất hiện.

| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `categoryId` | Long | Không | Giới hạn theo danh mục |
| `brand` | String | Không | Slug thương hiệu |
| `keyword` | String | Không | Từ khóa như `GET /api/v1/products` |
| `lang` | String | Không | `vi` (mặc định), `en`, `ja` — ngôn ngữ nhãn |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy bộ lọc thuộc tính thành công",
  "result": [
    {
      "attributeCode": "color",
      "attributeLabel": "Color",
      "multiValue": true,
      "values": [ { "valueCode": "black", "valueLabel": "Black", "count": 12 } ]
    }
  ],
  "timestamp": "2026-12-08T10:00:00"
}
```

Lọc danh sách: `GET /api/v1/products?attr=color:black&attr=color:white&attr=fit:oversize` — giá trị của cùng một thuộc tính là OR, các thuộc tính khác nhau là AND; token sai định dạng bị bỏ qua. Xem [api-product.md](./api-product.md).

---

## 2. Bảng size của sản phẩm (storefront)

- **Endpoint:** `GET /api/v1/products/{id}/size-chart`
- **Quyền hạn:** `PUBLIC`
- **Mô tả:** Bảng size theo thương hiệu × danh mục của sản phẩm.
- **Lỗi:** `404 RESOURCE_NOT_FOUND` khi chưa có bảng size; `404 PRODUCT_NOT_FOUND` khi sản phẩm không tồn tại.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy bảng size thành công",
  "result": {
    "id": 3, "brandId": 12, "brandName": "Teelab", "brandSlug": "teelab", "categoryId": 4, "categoryName": "Áo thun",
    "title": "Bảng size áo thun", "unit": "cm", "note": null,
    "rows": [ { "id": 21, "sizeLabel": "M", "sortOrder": 1, "chestCm": 92.0, "waistCm": 76.0, "lengthCm": 68.0 } ]
  },
  "timestamp": "2026-12-08T10:00:00"
}
```

Số đo `chestCm`, `waistCm`, `hipCm`, `lengthCm`, `shoulderCm`, `sleeveCm`, `inseamCm` có thể vắng (null) tùy danh mục.

## 3. Gợi ý size

- **Endpoint:** `POST /api/v1/products/{id}/size-advice`
- **Quyền hạn:** `PUBLIC` (cho phép cả tài khoản demo, không ghi dữ liệu)
- **Mô tả:** Chỉ gợi ý khi tồn tại bảng size của sản phẩm. Không có bảng size thì `hasChart = false` và không có `suggestedSize` (không đoán chung chung).

| Trường | Kiểu dữ liệu | Bắt buộc | Validation | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `heightCm` | Number | Có | 80 - 240 | Chiều cao |
| `weightKg` | Number | Có | 15 - 250 | Cân nặng |
| `chestCm` | Number | Không | 40 - 180 | Vòng ngực đo thực |
| `waistCm` | Number | Không | 40 - 180 | Vòng eo đo thực |

```json
{ "success": true, "code": 200, "message": "Gợi ý size thành công",
  "result": { "hasChart": true, "suggestedSize": "L", "chartTitle": "Bảng size áo thun", "matchedOn": "chest,waist" } }
```

---

## 4. Từ điển thuộc tính (admin)

- **Endpoint:** `GET /api/v1/admin/catalog/taxonomy`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_VIEW')`
- **Mô tả:** Toàn bộ thuộc tính và giá trị với nhãn `viLabel`, `enLabel`, `jaLabel`; `multiValue` cho biết được chọn nhiều giá trị.

## 5. Thuộc tính của một sản phẩm (admin)

- **Endpoint:** `GET /api/v1/admin/catalog/products/{productId}/attributes?lang=vi`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_VIEW')`
- **Mô tả:** Danh sách giá trị kèm `source` (`AI`/`MANUAL`), `confidence`, `locked`, và trạng thái công việc làm giàu (`enrichmentJobStatus`: `PENDING`, `RUNNING`, `READY`, `FAILED`; `enrichmentJobError`).

## 6. Lưu thuộc tính sửa tay (admin)

- **Endpoint:** `PUT /api/v1/admin/catalog/products/{productId}/attributes`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_EDIT')` (sau này `PERM_CATALOG_ENRICH_REVIEW`)
- **Mô tả:** Thay toàn bộ giá trị của từng thuộc tính được gửi bằng giá trị `MANUAL` và khóa thuộc tính đó trước AI. Gửi `valueCodes` rỗng để xóa hết giá trị.

```json
{ "attributes": [ { "attributeCode": "fit", "valueCodes": ["oversize"] }, { "attributeCode": "color", "valueCodes": ["black", "white"] } ] }
```

- **Lỗi:** `400 INVALID_REQUEST` khi thuộc tính/giá trị ngoài từ điển hoặc thuộc tính đơn trị nhận nhiều giá trị.

## 7. Duyệt thuộc tính AI (admin)

- **Endpoint:** `POST /api/v1/admin/catalog/products/{productId}/attributes/{attributeCode}/accept` và `POST /api/v1/admin/catalog/products/{productId}/attributes/accept-all`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_EDIT')` (sau này `PERM_CATALOG_ENRICH_REVIEW`)
- **Mô tả:** Chuyển giá trị `AI` thành `MANUAL` (một thuộc tính hoặc tất cả) và khóa trước các lần chạy AI sau.

## 8. Xếp hàng làm giàu thuộc tính bằng AI (admin)

- **Endpoint:** `POST /api/v1/admin/catalog/products/{productId}/enrichment/enqueue`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_EDIT')` (sau này `PERM_CATALOG_ENRICH_REVIEW`)
- **Response:** `{ "enqueuedCount": 1, "pendingCount": 5, "geminiConfigured": false }`

## 9. Nhập thuộc tính từ JSONL (Colab hoặc công cụ ngoài)

- **Endpoint:** `POST /api/v1/admin/catalog/enrichment/import`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_EDIT')` (sau này `PERM_CATALOG_ENRICH_REVIEW`)
- **Mô tả:** Nhận `multipart/form-data` (phần `file`). Biến thể thân văn bản thô (`application/x-ndjson`, `text/plain`) dùng `POST /api/v1/admin/catalog/enrichment/import/raw`, cùng quyền và cùng kết quả. Mỗi dòng là một JSON; dòng trống bị bỏ qua. Giá trị lưu với `source = AI`; thuộc tính đã sửa tay/duyệt bị bỏ qua (`skippedManual`).

```jsonl
{"product_id": 101, "attributes": {"color": {"values": ["black"], "confidence": 0.93}, "fit": "oversize"}, "confidence": 0.8}
{"product_id": 101, "attribute": "style", "value": ["streetwear"], "confidence": 0.7}
```

| Trường dòng | Mô tả |
| :--- | :--- |
| `product_id` | Bắt buộc, số nguyên |
| `attributes` | Đối tượng `mã thuộc tính → giá trị | mảng | {values, confidence}` |
| `attribute` + `value` | Dạng một thuộc tính mỗi dòng |
| `confidence` | 0–1, mặc định cho dòng; có thể ghi đè theo thuộc tính |

```json
{ "success": true, "code": 200, "message": "Nhập dữ liệu thuộc tính JSONL hoàn tất",
  "result": { "processedLines": 5, "updatedProducts": 1, "appliedAttributes": 3, "skippedManual": 0, "rejectedRows": 3, "errors": ["Dòng 3: JSON không hợp lệ (...)"] } }
```

`errors` giữ tối đa 50 mẫu. Hướng dẫn tạo tệp trên Colab: `COLAB.md` của lane.

---

## 10. Bản dịch sản phẩm (admin)

- **Endpoint:** `GET /api/v1/admin/catalog/products/{productId}/translations`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_VIEW')`
- **Mô tả:** Nguồn VI cùng bản `en` và `ja`: `productName`, `description`, `locked`, `needsReview`; `jobStatus`, `jobError`, `geminiConfigured`.

## 11. Sửa bản dịch (admin)

- **Endpoint:** `PUT /api/v1/admin/catalog/products/{productId}/translations/{lang}` (`lang` = `en` | `ja`)
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_EDIT')` (sau này `PERM_TRANSLATION_EDIT`)
- **Mô tả:** Sửa tay luôn khóa bản dịch (`locked = true`) trừ khi gửi `locked: false`; bản khóa không bao giờ bị AI ghi đè. Lưu xóa cờ `needsReview`.

| Trường | Kiểu dữ liệu | Validation | Mô tả |
| :--- | :--- | :--- | :--- |
| `productName` | String | Tối đa 255 | Tên đã dịch |
| `description` | String | | Mô tả đã dịch |
| `locked` | Boolean | | Mặc định `true` |

**Khi nội dung VI đổi** (sửa sản phẩm hoặc xuất bản): bản dịch đã khóa được gắn `needsReview = true` ("cần xem lại"); bản chưa khóa được xếp hàng dịch lại. Tên thương hiệu và model code được giữ nguyên khi dịch.

## 12. Xếp hàng dịch (admin)

- **Endpoint:** `POST /api/v1/admin/catalog/products/{productId}/translations/enqueue` — một sản phẩm
- **Endpoint:** `POST /api/v1/admin/catalog/translations/enqueue-all` — mọi sản phẩm `PUBLISHED`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_EDIT')` (sau này `PERM_TRANSLATION_EDIT`)
- **Response:** `{ "enqueuedCount": 120, "pendingCount": 120, "geminiConfigured": false }`

## 13. Công việc AI (admin)

- **Endpoint:** `GET /api/v1/admin/catalog/ai-jobs?productId=`
- **Quyền hạn:** `hasAuthority('PERM_PRODUCT_VIEW')`
- **Mô tả:** Công việc của một sản phẩm, hoặc 20 công việc `PENDING` cũ nhất khi không có `productId`.

## 14. Bảng size (admin)

- **Endpoint:** `GET /api/v1/admin/size-charts`, `GET /api/v1/admin/size-charts/{id}` — `hasAuthority('PERM_PRODUCT_VIEW')`
- **Endpoint:** `POST /api/v1/admin/size-charts` (HTTP 201), `PUT /api/v1/admin/size-charts/{id}`, `DELETE /api/v1/admin/size-charts/{id}` — `hasAuthority('PERM_PRODUCT_EDIT')`
- **Mô tả:** Mỗi cặp thương hiệu × danh mục có tối đa một bảng size; nhãn size không trùng trong một bảng.

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `brandId` | Long | Có | Thương hiệu |
| `categoryId` | Long | Có | Danh mục |
| `title` | String | Không | Tối đa 150 ký tự |
| `unit` | String | Không | Mặc định `cm` |
| `note` | String | Không | Ghi chú |
| `rows[]` | Array | Có | Ít nhất một dòng: `sizeLabel` (bắt buộc, tối đa 30), `sortOrder`, các số đo cm lớn hơn 0 (`chestCm`, `waistCm`, `hipCm`, `lengthCm`, `shoulderCm`, `sleeveCm`, `inseamCm`) |

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** dữ liệu không hợp lệ.
- **HTTP 403 Forbidden:** thiếu authority.
- **HTTP 404 Not Found:** `PRODUCT_NOT_FOUND`, `RESOURCE_NOT_FOUND`.
- **HTTP 409 Conflict:** bảng size của thương hiệu × danh mục đã tồn tại.
