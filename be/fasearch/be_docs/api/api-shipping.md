# TÀI LIỆU API: MODULE SHIPPING (VẬN CHUYỂN & BẢN ĐỒ)

Module `shipping` tính phí vận chuyển theo khu vực, trọng lượng và tọa độ nếu có. Hạng thành viên đủ điều kiện hoặc voucher `FREE_SHIP` hợp lệ miễn toàn bộ phí. API đặt hàng trực tuyến tính lại phí trước khi lưu đơn. Xem [api-order.md](./api-order.md).

---

## 1. Tính phí vận chuyển tự động (FR-41)

- **Endpoint:** `POST /api/v1/orders/calculate-shipping-fee`
- **Quyền hạn:** `CUSTOMER`
- **Mô tả:** Tính phí và thời gian giao hàng cho tỉnh/thành phố, trọng lượng và ghim đã khai báo. Trang sản phẩm và trang thanh toán dùng cùng API này.

### Request Body
```json
{
  "province": "Thành phố Hồ Chí Minh",
  "ward": "Phường Tây Thạnh",
  "quantity": 1,
  "deliveryLatitude": 10.8070354,
  "deliveryLongitude": 106.6287031,
  "voucherCode": "FREESHIP",
  "selectedSkuIds": [101]
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `province` | String | Có | Tên tỉnh/thành phố trong danh mục hiện hành, tối đa 100 ký tự. |
| `ward` | String | Có nếu thiếu `district` | Tên phường, xã hoặc đặc khu thuộc tỉnh/thành phố đã chọn, tối đa 100 ký tự. Dấu tiếng Việt phải khớp danh mục. |
| `district` | String | Không | Trường tương thích cho báo giá cũ, tối đa 100 ký tự. Nếu thiếu `ward`, API dùng tỉnh/thành phố để tính phí. |
| `quantity` | Integer | Không | Số món cho ước tính ở trang sản phẩm khi chưa có dòng giỏ hàng (`1`–`999`). Chỉ dùng khi `estimateOnly: true` và không có `selectedSkuIds`/`demoItems`. |
| `estimateOnly` | Boolean | Không | Khi `true` (và không có `selectedSkuIds`/`demoItems`), bỏ qua kiểm tra giỏ hàng/hạng/voucher và dùng `quantity` để ước tính phí ở trang sản phẩm hoặc trang địa chỉ đã lưu. Mặc định `false` (đánh giá toàn bộ giỏ hàng để áp dụng miễn phí vận chuyển theo hạng/voucher). |
| `totalWeightGram` | Integer | Không | Chỉ để tương thích. Server bỏ qua giá trị này và tự tính trọng lượng bằng 300 g nhân số món: từ `demoItems`, từ `selectedSkuIds`, từ `quantity`, hoặc từ toàn bộ dòng có thể mua trong giỏ khi không gửi gì. Cùng cách tính với đặt hàng. |
| `deliveryLatitude` | Double | Không | Vĩ độ giao hàng `[-90, 90]`, gửi cùng `deliveryLongitude` |
| `deliveryLongitude` | Double | Không | Kinh độ giao hàng `[-180, 180]`, gửi cùng `deliveryLatitude` |
| `voucherCode` | String | Không | Mã voucher, tối đa 50 ký tự; chỉ loại `FREE_SHIP` miễn phí vận chuyển |
| `selectedSkuIds` | List&lt;Long&gt; | Không | Danh sách tối đa 200 SKU dùng để tính tiền hàng và kiểm tra miễn phí vận chuyển theo hạng hoặc voucher. Khi không gửi trường này, bỏ qua các dòng `HIDDEN`. |
| `demoItems` | List&lt;Object&gt; | Chỉ dành cho demo | Dòng hàng cục bộ theo [hợp đồng báo giá giỏ hàng](./api-order.md). Gửi trường này thay cho `selectedSkuIds`. Voucher `FREE_SHIP` dùng cùng tập SKU và số lượng để kiểm tra điều kiện. |


Phí theo tỉnh dùng mã hành chính. TP. Hồ Chí Minh (79) có mức 25.000đ. Hà Nội (01), Đà Nẵng (48) và Đồng Nai (75) có mức 30.000đ. Các tỉnh/thành phố khác có mức 35.000đ. Mức này áp dụng đến 2.000 g. Mỗi 500 g vượt mức, kể cả phần lẻ, cộng 5.000đ.

Phí theo khoảng cách là 15.000đ đến 3 km, 25.000đ đến 7 km và 35.000đ đến 15 km. Mỗi km vượt 15 km, kể cả phần lẻ, cộng 3.000đ, tối đa 150.000đ cho phần tính theo khoảng cách.

- Khi thiếu ghim, áp dụng phí theo tỉnh và trọng lượng. Ngoại lệ: TP. Hồ Chí Minh (79) có phường/xã trải ~100 km sau sáp nhập năm 2025 (gồm Bình Dương, Bà Rịa–Vũng Tàu cũ), nên khi đã chọn phường/xã, phí không ghim tính theo khoảng cách đường đi (Google Routes, DRIVE) từ kho đến tâm phường/xã theo bảng phí khoảng cách ở trên (tối đa 150.000đ) cộng phụ phí trọng lượng, `method: "ward-estimate"`. Routes lỗi thì dùng khoảng cách đường chim bay × hệ số đường đi (`shipping.road-factor`). Không xác định được tâm phường/xã (chưa cấu hình Google, lỗi/timeout, không có kết quả cấp phường/xã) thì về phí theo tỉnh 25.000đ. Báo giá cũ chỉ có quận (không có phường/xã) vẫn dùng phí theo tỉnh.
- Khoảng cách của mỗi phường/xã được lưu trong bộ nhớ tiến trình (LRU tối đa 4.096 mục, cùng khóa chuẩn hóa với cache tâm phường/xã), nên báo giá ở giỏ hàng/trang thanh toán và phí tính lại khi đặt hàng trùng nhau khi kết quả Routes đã được lưu. Khi Google lỗi, lần thử lại sau 60 giây (geocode) hoặc 15 phút (Routes) có thể đổi phí, nên đơn có thể trả `QUOTE_CHANGED` một lần. Kết quả Routes giữ suốt vòng đời tiến trình và không bao giờ bị kết quả dự phòng ghi đè (kể cả khi hai yêu cầu chạy song song); kết quả dự phòng (đường chim bay) thử lại Routes sau 15 phút. Mỗi phường/xã chỉ gọi Google một lần (Geocoding + Routes) cho tới khi tiến trình khởi động lại.
- Công tắc `fasearch.maps.enabled` (biến môi trường `FASEARCH_MAPS_ENABLED`, mặc định `true`). Đặt `false` tắt mọi lệnh gọi Google (kể cả geocode địa chỉ kho lúc khởi động): mọi báo giá không ghim dùng phí theo tỉnh, có ghim dùng `estimate` nhưng không thấp hơn phí theo tỉnh. Không đặt `false` ở môi trường thật.
- Ghim cách phường/xã đã chọn quá 5 km (`ShippingServiceImpl.MAX_PIN_DISTANCE_FROM_WARD_KM`) bị bỏ qua và áp dụng phí không ghim của phường/xã đó (tại TP. Hồ Chí Minh là `ward-estimate`). Tâm phường/xã lấy bằng Google Geocoding theo tên chuẩn của phường/xã và tỉnh/thành phố trong danh mục (`partial_match` bị bỏ qua; chỉ chấp nhận kết quả cấp phường/xã như `ward`, `sublocality`, `sublocality_level_*`, `administrative_area_level_3`, `administrative_area_level_4`; kết quả rơi về tâm thành phố/tỉnh/quận coi như không xác định được; với TP. Hồ Chí Minh, tâm nằm ngoài ranh giới TP.HCM (`HoChiMinhShippingBoundary`, ví dụ phường trùng tên ở tỉnh khác) cũng coi như không xác định được → phí theo tỉnh, thử lại sau 60 giây), lưu trong cache LRU tối đa 4.096 mục (`ShippingServiceImpl.MAX_WARD_CACHE_ENTRIES`) theo khóa chuẩn hóa (NFC, cắt khoảng trắng đầu/cuối, gộp khoảng trắng, không phân biệt hoa/thường), thử lại mục lỗi sau 60 giây.
- Với TP. Hồ Chí Minh (79), ghim phải nằm trong địa giới thành phố sau sáp nhập năm 2025. Khi xác định được tâm phường/xã và ghim nằm trong bán kính 5 km, áp dụng phí theo khoảng cách cộng phụ phí trọng lượng. Khi không xác định được tâm phường/xã (chưa cấu hình Google, lỗi/timeout hoặc không có kết quả cấp phường/xã), áp dụng `max(phí theo tỉnh + phụ phí trọng lượng, phí theo khoảng cách + phụ phí trọng lượng)` (chọn phí theo tỉnh khi bằng nhau), bảo đảm không bao giờ rẻ hơn phí không ghim.
- Với các tỉnh/thành phố khác, chọn mức phí cao hơn giữa phí theo tỉnh và phí theo khoảng cách cộng phụ phí trọng lượng. Khi hai mức bằng nhau, chọn phí theo tỉnh.
- Phụ phí trọng lượng là 5.000đ cho mỗi 500 g vượt 2.000 g, kể cả phần lẻ. Áp dụng cho mọi cách tính: không ghim, theo khoảng cách, báo giá, đặt hàng và ước tính ở trang sản phẩm.

Trang sản phẩm gửi tỉnh/thành phố, phường/xã và ghim nếu có từ địa chỉ đã lưu. Trang gửi số món (`quantity`) và server tính trọng lượng 300 g mỗi món. Phí hiển thị là phí cơ sở. Khi có dòng giỏ hàng, API miễn phí theo hạng nếu tiền hàng sau giá sale và giảm hạng đạt ngưỡng, trước voucher và điểm. Đặt hàng kiểm tra lại trên các SKU được mua.

Địa giới TP. Hồ Chí Minh dùng dữ liệu © OpenStreetMap contributors theo giấy phép ODbL 1.0. [Nguồn ranh giới](https://www.openstreetmap.org/relation/1973756) · [Giấy phép dữ liệu](https://www.openstreetmap.org/copyright).

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Tính phí vận chuyển thành công",
  "result": {
    "shippingFee": 0,
    "fee": 0,
    "baseFee": 15000,
    "shippingDiscount": 15000,
    "tierName": "Bạc",
    "tierDiscountPercent": 5,
    "tierShippingDiscount": 15000,
    "distanceKm": 0.0,
    "distance_km": 0.0,
    "method": "estimate",
    "estimatedDays": "1 - 3 ngày"
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

- `baseFee` là phí cơ sở, `shippingDiscount` là phần được miễn và `shippingFee` là phí thực thu. Nếu đạt cả hai ưu đãi, hệ thống ghi khoản giảm phí cho hạng một lần. `tierShippingDiscount` chỉ phản ánh phần phí được miễn theo hạng.
- `method` và `estimatedDays` theo mức phí được chọn. `google` dùng khoảng cách đường đi từ Google Routes. `estimate` dùng khoảng cách đường chim bay nhân hệ số đường đi khi Google lỗi hoặc chưa cấu hình. `ward-estimate` là phí không ghim tại TP. Hồ Chí Minh, tính theo khoảng cách từ kho đến tâm phường/xã (đường đi, hoặc đường chim bay × hệ số khi Routes lỗi) và trả `distanceKm`. `flat` dùng phí theo tỉnh và trả `distanceKm: null`. `fee` và `distance_km` là alias của `shippingFee` và `distanceKm`.

### Response Lỗi thường gặp
- **HTTP 400 Bad Request** (`4111 INVALID_SHIPPING_ADDRESS`): Thiếu khu vực, tỉnh/thành phố không có trong danh mục, phường/xã không hợp lệ, hoặc ghim nằm ngoài TP. Hồ Chí Minh khi chọn thành phố này. `errors` xác định trường cần sửa. Lỗi ghim dùng trường `deliveryLatitude`.
- **HTTP 400 Bad Request:** `400 INVALID_REQUEST` — "Dữ liệu yêu cầu không hợp lệ." (tọa độ lệch cặp; thông báo thực tế có thể chi tiết hơn); xác thực body trả mã `400`, thông báo "Dữ liệu không hợp lệ." và thông tin trường. Khi gửi voucher: `400 CART_EMPTY` — "Giỏ hàng đang trống."; `4102 VOUCHER_PAUSED` — "Voucher đang tạm dừng."; `4103 VOUCHER_NOT_STARTED` — "Voucher chưa đến thời gian sử dụng."; `4104 VOUCHER_EXPIRED` — "Voucher đã hết hạn."; `4106 VOUCHER_NOT_APPLICABLE` — "Voucher không áp dụng cho giỏ hàng này.".
- **HTTP 401 Unauthorized:** `401 UNAUTHENTICATED` — "Bạn cần đăng nhập để truy cập tài nguyên này.".
- **HTTP 403 Forbidden:** `403 ACCESS_DENIED` — "Bạn không có quyền truy cập tài nguyên này.".
- **HTTP 404 Not Found:** Khi gửi voucher: `404 CUSTOMER_NOT_FOUND` — "Không tìm thấy khách hàng."; `4101 VOUCHER_UNKNOWN` — "Không tìm thấy mã Voucher.".
- **HTTP 409 Conflict:** Khi gửi voucher: `4105 VOUCHER_EXHAUSTED` — "Voucher đã hết lượt sử dụng."; `4208 LOYALTY_STATE_CONFLICT` — "Trạng thái điểm đã thay đổi. Tải lại và thử lại.".
- **HTTP 409 Conflict** (`4110 CART_SKU_UNAVAILABLE`): Yêu cầu có voucher và danh sách chọn chứa SKU đã ẩn. Tải lại giỏ trước khi thử lại.

### Cập nhật danh mục địa chỉ

Danh mục nguồn nằm trong `fe/src/lib/vietnam-address/`. Sau khi cập nhật danh sách tỉnh/thành phố hoặc các tệp phường/xã, chạy lệnh sau từ thư mục gốc của repo với Node.js 22.18 trở lên.

```sh
node be/fasearch/scripts/generate-shipping-areas.mjs
```

Lệnh tạo `be/fasearch/src/main/resources/shipping/vietnam-address.json`. Test BE `ShippingDataParityTest` chạy lệnh với `--check` và đối chiếu giá trị 300 g mỗi món với FE. Hai test này tự bỏ qua (JUnit assumption) khi checkout không có mã nguồn FE hoặc Node.js dưới 22.18.

---

## 2. Gợi ý địa chỉ (Maps Autocomplete)

- **Endpoint:** `GET /api/v1/shipping/maps/autocomplete`
- **Quyền hạn:** `CUSTOMER`
- **Mô tả:** Gợi ý địa chỉ từ chuỗi người dùng nhập (Google Places). Giới hạn 20 yêu cầu mỗi người dùng mỗi phút; kết quả được cache 5 phút.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `input` | String | Có | Chuỗi địa chỉ đang gõ (không trống, tối đa 200 ký tự) |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Địa chỉ gợi ý",
  "result": [
    {
      "placeId": "ChIJ8Wv3pLwndTERgdbQh3x4qJQ",
      "label": "140 Lê Trọng Tấn, Tây Thạnh, Tân Phú, Thành phố Hồ Chí Minh"
    }
  ],
  "timestamp": "2026-11-05T09:00:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `400 INVALID_REQUEST` — "Dữ liệu yêu cầu không hợp lệ." (`input` trống hoặc quá dài); thiếu `input` trả mã `400` với thông báo "Thiếu tham số 'input'.".
- **HTTP 401 Unauthorized:** `401 UNAUTHENTICATED` — "Bạn cần đăng nhập để truy cập tài nguyên này.".
- **HTTP 403 Forbidden:** `403 ACCESS_DENIED` — "Bạn không có quyền truy cập tài nguyên này.".
- **HTTP 429 Too Many Requests:** `4303 MAPS_RATE_LIMITED` — "Vui lòng chờ trước khi tìm địa chỉ tiếp".
- **HTTP 503 Service Unavailable:** `4301 MAPS_NOT_CONFIGURED` — "Chưa bật tìm địa chỉ; hãy chọn ghim trên bản đồ"; `4302 MAPS_UNAVAILABLE` — "Tìm địa chỉ đang bận; hãy chọn ghim trên bản đồ".

---

## 3. Chuyển địa chỉ thành tọa độ (Maps Geocode)

- **Endpoint:** `GET /api/v1/shipping/maps/geocode`
- **Quyền hạn:** `CUSTOMER`
- **Mô tả:** Lấy tọa độ giao hàng từ `placeId` (kết quả gợi ý) hoặc từ chuỗi địa chỉ. Cùng giới hạn tốc độ và cache như mục 2.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `placeId` | String | Không | ID địa điểm từ mục 2; ưu tiên sử dụng khi khác `null` |
| `address` | String | Không | Địa chỉ dạng chuỗi; ít nhất một trong hai tham số phải không trống và dài tối đa 255 ký tự |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Vị trí giao hàng",
  "result": {
    "latitude": 10.8070354,
    "longitude": 106.6287031,
    "formattedAddress": "140 Lê Trọng Tấn, Tây Thạnh, Tân Phú, Thành phố Hồ Chí Minh, Việt Nam",
    "placeId": "ChIJ8Wv3pLwndTERgdbQh3x4qJQ"
  },
  "timestamp": "2026-11-05T09:00:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `400 INVALID_REQUEST` — "Dữ liệu yêu cầu không hợp lệ." (cả hai tham số đều thiếu, trống hoặc quá dài).
- **HTTP 401 Unauthorized:** `401 UNAUTHENTICATED` — "Bạn cần đăng nhập để truy cập tài nguyên này.".
- **HTTP 403 Forbidden:** `403 ACCESS_DENIED` — "Bạn không có quyền truy cập tài nguyên này.".
- **HTTP 404 Not Found:** `404 RESOURCE_NOT_FOUND` — "Không tìm thấy tài nguyên.".
- **HTTP 429 Too Many Requests:** `4303 MAPS_RATE_LIMITED` — "Vui lòng chờ trước khi tìm địa chỉ tiếp".
- **HTTP 503 Service Unavailable:** `4301 MAPS_NOT_CONFIGURED` — "Chưa bật tìm địa chỉ; hãy chọn ghim trên bản đồ"; `4302 MAPS_UNAVAILABLE` — "Tìm địa chỉ đang bận; hãy chọn ghim trên bản đồ".
