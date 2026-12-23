# TÀI LIỆU API: MODULE AUTH (XÁC THỰC & PHÂN QUYỀN)

Module `auth` chịu trách nhiệm quản lý đăng nhập, cấp phát JWT Token, đăng ký tài khoản khách hàng, kiểm soát phân quyền dựa trên vai trò (RBAC), quên/đặt lại mật khẩu, xác thực email và quản lý danh sách tài khoản hệ thống.

Trong `ApiResponse`, các trường `null` (bao gồm `result` và `errors`) được bỏ khỏi JSON; các ví dụ thành công bên dưới phản ánh điều này.

---

## 1. Đăng nhập hệ thống (FR-05)

- **Endpoint:** `POST /api/v1/auth/login`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Xác thực bằng tên đăng nhập, email hoặc số điện thoại cùng mật khẩu, trả về Access Token JWT có thời hạn. Định danh được tự phân loại sau khi cắt khoảng trắng đầu/cuối: chứa `@` → tìm theo email không phân biệt hoa/thường; khớp số điện thoại Việt Nam (`0xxxxxxxxx` / `+84xxxxxxxxx` / `84xxxxxxxxx`, bỏ khoảng trắng, dấu chấm, gạch ngang) → chuẩn hóa song song hai dạng `0xxxxxxxxx` và `+84xxxxxxxxx` để đối chiếu duy nhất qua hồ sơ khách hàng hoặc nhân viên; trường hợp còn lại → tên đăng nhập. Nếu có nhiều hơn một tài khoản đang hoạt động khớp cùng email hoặc số điện thoại chuẩn hóa, hệ thống từ chối đăng nhập bằng định danh đó và trả cùng lỗi `401` (`INVALID_CREDENTIALS`) như khi sai định danh hoặc mật khẩu. Định danh không tồn tại hoặc không rõ ràng vẫn chạy một lần so khớp mật khẩu giả để thời gian phản hồi không lộ việc tài khoản có tồn tại hay không. Nếu email/số điện thoại không khớp hồ sơ nào, hệ thống thử thêm tên đăng nhập trùng nguyên văn (tên đăng nhập có dạng email/số điện thoại vẫn đăng nhập được). Giới hạn đăng nhập sai (trong bộ nhớ, cửa sổ 15 phút, chỉ đếm lần sai, áp dụng cả khách hàng và nhân viên): 30 lần theo IP client (IP thật do Cloudflare gắn, chỉ tin khi kết nối đến từ loopback) và 5 lần theo định danh đã chuẩn hóa → `429`; 10 lần theo tài khoản đã phân giải (cộng dồn qua tên đăng nhập/email/số điện thoại) → từ chối bằng cùng lỗi `401` để không lộ hai định danh thuộc cùng tài khoản. Riêng tài khoản demo công khai (`is_demo = true`) chỉ đếm lần sai theo IP client, bỏ qua bộ đếm theo định danh và theo tài khoản để một người dùng thử sai không khóa tài khoản demo của người khác. Đăng nhập đúng xóa bộ đếm của định danh và tài khoản.

### Request Body
```json
{
  "username": "admin",
  "password": "Password@123"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `username` | String | Có | Tên đăng nhập, email hoặc số điện thoại (chấp nhận alias `identifier`) |
| `password` | String | Có | Mật khẩu tài khoản |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Đăng nhập thành công",
  "result": {
    "accessToken": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbiIsInJvbGUiOiJBRE1JTiJ9...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "username": "admin",
    "role": "SYSTEM_ADMIN",
    "emailVerified": true
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Dữ liệu không hợp lệ (code `400`, message `Dữ liệu không hợp lệ.`).
- **HTTP 401 Unauthorized:** `INVALID_CREDENTIALS` (401): `Tên đăng nhập hoặc mật khẩu không đúng.`
- **HTTP 403 Forbidden:** `ACCOUNT_LOCKED` (403): `Tài khoản đã bị khóa.`; `ACCOUNT_INACTIVE` (403): `Tài khoản đang không hoạt động.`; `EMAIL_NOT_VERIFIED` (403): `Tài khoản chưa xác thực email`.
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau`.

---

## 2. Đăng ký tài khoản Khách hàng (FR-06)

- **Endpoint:** `POST /api/v1/auth/register`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Khách hàng mới tự tạo tài khoản mua sắm trực tuyến (tự động gán vai trò `CUSTOMER`) và thử gửi email xác thực; đăng ký vẫn thành công nếu gửi thất bại.

### Request Body
```json
{
  "username": "customer01",
  "password": "Password@123",
  "email": "customer01@fasearch.com",
  "firstName": "Nguyễn",
  "lastName": "Văn A",
  "phoneNumber": "0987654321",
  "gender": "MALE"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Validation | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `username` | String | Có | 4 - 50 ký tự | Tên đăng nhập duy nhất |
| `password` | String | Có | 6 - 100 ký tự | Mật khẩu đăng nhập |
| `email` | String | Có | Định dạng Email | Email nhận thông báo và xác thực |
| `firstName` | String | Không | | Tên đệm và tên gọi |
| `lastName` | String | Có | Không để trống | Họ người dùng |
| `phoneNumber`| String | Có | Duy nhất | Số điện thoại liên hệ |
| `gender` | String | Không | `MALE`, `FEMALE`, `OTHER` | Giới tính |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Đăng ký tài khoản thành công",
  "result": {
    "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
    "tokenType": "Bearer",
    "expiresIn": 86400,
    "username": "customer01",
    "role": "CUSTOMER",
    "emailVerified": false
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation (code `400`, message `Dữ liệu không hợp lệ.`); `USERNAME_ALREADY_EXISTS` (400): `Tên đăng nhập đã tồn tại.`; `EMAIL_ALREADY_EXISTS` (400): `Email đã tồn tại.`; `PHONE_NUMBER_ALREADY_EXISTS` (400): `Số điện thoại đã tồn tại`.
- **HTTP 404 Not Found:** `ROLE_NOT_FOUND` (404): `Không tìm thấy vai trò.`
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau` (quá 10 lần đăng ký bị trùng tên đăng nhập/email/số điện thoại trong 15 phút từ cùng IP client).

---

## 3. Xem thông tin tài khoản hiện tại (FR-07)

- **Endpoint:** `GET /api/v1/auth/my-info`
- **Quyền hạn:** Tài khoản đã xác thực (Cần Header `Authorization: Bearer <token>`; không có `@PreAuthorize`)
- **Mô tả:** Trích xuất định danh từ token JWT để lấy hồ sơ tài khoản đang đăng nhập.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy thông tin tài khoản thành công",
  "result": {
    "id": 1,
    "customerId": null,
    "username": "admin",
    "email": "admin@fasearch.com",
    "role": "SYSTEM_ADMIN",
    "status": "ACTIVE",
    "emailVerified": true,
    "createdAt": "2026-10-25T08:00:00",
    "permissions": ["ORDER_VIEW", "ORDER_UPDATE_STATUS", "...", "TRASH_RESTORE"],
    "isDemo": false
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

| Trường | Kiểu dữ liệu | Mô tả |
| :--- | :--- | :--- |
| `customerId` | Long | Mã hồ sơ khách hàng; `null` nếu tài khoản không có hồ sơ |
| `emailVerified` | Boolean | Trạng thái xác thực email |
| `permissions` | String[] | Mã quyền nghiệp vụ hiệu lực (mục 15): `OWNER` = mọi mã; `STAFF` = hợp (union) mã của các Vai trò được gán; `SYSTEM_ADMIN` và `CUSTOMER` = `[]`. Chỉ để giao diện ẩn/hiện, BE vẫn kiểm tra quyền ở từng endpoint |
| `isDemo` | Boolean | `true` nếu là tài khoản demo công khai chỉ xem (`tai_khoan.is_demo`); `false` với mọi tài khoản khác |

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized:** Thiếu token hoặc token không hợp lệ / hết hạn.
- **HTTP 404 Not Found:** `USER_NOT_FOUND` (404): `Không tìm thấy người dùng.`

---

## 4. Quản lý danh sách tài khoản (FR-01)

- **Endpoint:** `GET /api/v1/auth/accounts`
- **Quyền hạn:** `SYSTEM_ADMIN` (`OWNER`, `STAFF` và `CUSTOMER` nhận 403)
- **Mô tả:** Xem danh sách toàn bộ tài khoản có phân trang và bộ lọc tìm kiếm.

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi mỗi trang (mặc định: `10`) |
| `sort` | String | Không | Tiêu chí sắp xếp (mặc định `id,desc`). Cho phép `id`, `username`, `email`, `status`, `createdAt`; tài khoản demo chỉ được sắp theo `id` (các trường khác bị bỏ qua và rơi về `id,desc`) |
| `keyword` | String | Không | Tìm theo tên đăng nhập hoặc email. Với phiên demo, từ khóa khác rỗng trả về trang rỗng. |
| `role` | String | Không | `SYSTEM_ADMIN`, `OWNER`, `STAFF`, `CUSTOMER` |
| `status` | String | Không | `ACTIVE`, `INACTIVE`, `LOCKED`, `DELETED` |
| `internal` | Boolean | Không | `true` chỉ trả tài khoản `SYSTEM_ADMIN`, `OWNER` và `STAFF` trong một truy vấn phân trang ở máy chủ, sắp xếp ổn định theo `sort`. Bỏ qua khi có `role` |
| `unlinked` | Boolean | Không | `true` chỉ trả tài khoản chưa gắn với hồ sơ nhân sự nào (tra cứu để liên kết hồ sơ) |

Trong phiên demo, tên đăng nhập và email của tài khoản khác được che. Ví dụ, tên đăng nhập hiển thị dạng `a***` và email dạng `a***@example.invalid`. Phiên demo vẫn thấy thông tin đầy đủ của chính mình.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách tài khoản thành công",
  "result": {
    "content": [
      {
        "id": 1,
        "customerId": null,
        "username": "admin",
        "email": "admin@fasearch.com",
        "role": "SYSTEM_ADMIN",
        "status": "ACTIVE",
        "emailVerified": true,
        "createdAt": "2026-10-25T08:00:00"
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
- **HTTP 403 Forbidden:** Không phải `SYSTEM_ADMIN`.

---

## 5. Thêm mới tài khoản nội bộ (FR-02)

- **Endpoint:** `POST /api/v1/auth/accounts`
- **Quyền hạn:** `SYSTEM_ADMIN` hoặc `OWNER`
- **Mô tả:** Quản trị hệ thống khởi tạo tài khoản nội bộ: nhân viên (`STAFF`), Chủ cửa hàng (`OWNER`) hoặc Quản trị hệ thống (`SYSTEM_ADMIN`). Tạo `OWNER` chỉ được khi chưa có `OWNER` hoạt động nào (khởi tạo ban đầu, do `SYSTEM_ADMIN`); sau đó chỉ `OWNER` được tạo `OWNER` khác (`403 ACCESS_DENIED`). `OWNER` không tạo được `SYSTEM_ADMIN`. Việc gán Vai trò cho nhân viên do `OWNER` thực hiện ở mục 16.

### Request Body
```json
{
  "username": "staff02",
  "password": "Password@123",
  "email": "staff02@fasearch.com",
  "role": "STAFF"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `username` | String | Có | 3 - 50 ký tự, duy nhất |
| `password` | String | Có | Tối thiểu 6 ký tự |
| `email` | String | Có | Định dạng Email, duy nhất |
| `role` | String | Không | `SYSTEM_ADMIN`, `OWNER`, `STAFF`, `CUSTOMER` (mặc định `STAFF`) |

### Response Thành công (HTTP 201 Created)
```json
{
  "success": true,
  "code": 201,
  "message": "Tạo tài khoản mới thành công",
  "result": {
    "id": 3,
    "customerId": null,
    "username": "staff02",
    "email": "staff02@fasearch.com",
    "role": "STAFF",
    "status": "ACTIVE",
    "emailVerified": false,
    "createdAt": "2026-10-25T15:30:00"
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation (code `400`, message `Dữ liệu không hợp lệ.`); `USERNAME_ALREADY_EXISTS` (400): `Tên đăng nhập đã tồn tại.`; `EMAIL_ALREADY_EXISTS` (400): `Email đã tồn tại.`
- **HTTP 403 Forbidden:** Không phải `SYSTEM_ADMIN`.
- **HTTP 404 Not Found:** `ROLE_NOT_FOUND` (404): `Không tìm thấy vai trò.`

---

## 6. Cập nhật tài khoản (FR-03)

- **Endpoint:** `PUT /api/v1/auth/accounts/{id}` (hoặc `PATCH`)
- **Quyền hạn:** `SYSTEM_ADMIN` hoặc `OWNER` (`OWNER` chỉ sửa được tài khoản `OWNER` và `STAFF`)
- **Mô tả:** Cập nhật email, trạng thái tài khoản, vai trò hoặc đặt lại mật khẩu; chỉ các trường được gửi lên mới đổi.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | Mã tài khoản |

### Request Body
```json
{
  "email": "staff02_new@fasearch.com",
  "status": "ACTIVE",
  "role": "STAFF",
  "newPassword": "NewPassword@123"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `email` | String | Không | Định dạng Email, duy nhất |
| `status` | String | Không | `ACTIVE`, `INACTIVE`, `LOCKED`, `DELETED` |
| `role` | String | Không | `SYSTEM_ADMIN`, `OWNER`, `STAFF` (từ chối mọi đổi tầng từ hoặc sang `CUSTOMER`: `403`). Đổi sang tầng khác `STAFF` sẽ xóa các Vai trò đã gán cho tài khoản |
- **Quy tắc quản trị (403 `ACCESS_DENIED`):** không đặt `newPassword` cho tài khoản `CUSTOMER` (khách dùng quên mật khẩu); nâng tài khoản lên `OWNER` hoặc đặt lại mật khẩu của `OWNER` chỉ khi chưa có `OWNER` hoạt động nào, sau đó chỉ `OWNER` được làm (`OWNER` vẫn đặt lại được mật khẩu `STAFF`). Mọi `newPassword` do quản trị đặt đều tăng `token_version`, nên phiên đang mở của tài khoản đó hết hiệu lực.
| `newPassword` | String | Không | Tối thiểu 6 ký tự |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Cập nhật tài khoản thành công",
  "result": {
    "id": 3,
    "customerId": null,
    "username": "staff02",
    "email": "staff02_new@fasearch.com",
    "role": "STAFF",
    "status": "ACTIVE",
    "emailVerified": false,
    "createdAt": "2026-10-25T15:30:00"
  },
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation; `EMAIL_ALREADY_EXISTS` (400): `Email đã tồn tại.`; `INVALID_REQUEST` (400), mặc định `Dữ liệu yêu cầu không hợp lệ.`, được service ghi đè thành `Chỉ được đổi tầng tài khoản giữa Nhân viên, Chủ cửa hàng và Quản trị hệ thống.`
- **HTTP 403 Forbidden:** Không phải `SYSTEM_ADMIN`; `ACCESS_DENIED` (403), mặc định `Bạn không có quyền truy cập tài nguyên này.`, được ghi đè thành `Không thể đổi vai trò hoặc trạng thái của chính tài khoản đang đăng nhập.` khi tự đổi role/status.
- **HTTP 404 Not Found:** `USER_NOT_FOUND` (404): `Không tìm thấy người dùng.`; `ROLE_NOT_FOUND` (404): `Không tìm thấy vai trò.`

---

## 7. Khóa / Xóa mềm tài khoản (FR-04)

- **Endpoint:** `DELETE /api/v1/auth/accounts/{id}`
- **Quyền hạn:** `SYSTEM_ADMIN`
- **Mô tả:** Chuyển trạng thái tài khoản thành `DELETED` và cập nhật `da_xoa = true` (kèm `ngay_xoa`, `nguoi_xoa` từ security context, `ly_do_xoa`) để vô hiệu hóa tài khoản mà không mất dữ liệu lịch sử. `token_version` tăng ngay khi xóa, nên token đã cấp trước đó mất hiệu lực và không thể sống lại kể cả khi tài khoản được khôi phục rồi bật lại; bộ lọc JWT cũng từ chối mọi tài khoản không `ACTIVE` hoặc đã `da_xoa = true`. **Chặn** tự xóa tài khoản đang đăng nhập, chặn xóa `SYSTEM_ADMIN` đang `ACTIVE` cuối cùng, và chặn khi còn hồ sơ `nhan_vien`/`khach_hang` liên kết.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | Mã tài khoản |

### Request Body (không bắt buộc)
| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `reason` | String | Không | Lý do xóa, được cắt khoảng trắng, tối đa 255 ký tự |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Xóa tài khoản thành công",
  "result": true,
  "timestamp": "2026-10-25T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation lý do (code `400`, message `Dữ liệu không hợp lệ.`, chi tiết `Lý do xóa tối đa 255 ký tự`).
- **HTTP 403 Forbidden:** Không phải `SYSTEM_ADMIN`.
- **HTTP 404 Not Found:** `USER_NOT_FOUND` (404): `Không tìm thấy người dùng.`
- **HTTP 409 Conflict:** `DELETE_NOT_ALLOWED` (4404): mặc định `Không thể xóa đối tượng này`; `DELETE_BLOCKED_BY_REFERENCES` (4403): mặc định `Không thể xóa vì còn dữ liệu tham chiếu`. Message thực tế lần lượt: `Không thể xóa tài khoản đang đăng nhập. Hãy dùng một tài khoản Quản trị viên khác.`, `Không thể xóa Quản trị viên đang hoạt động cuối cùng của hệ thống.`, hoặc `Không thể xóa tài khoản vì còn <số> hồ sơ nhân sự hoặc khách hàng liên kết. Hãy xử lý hồ sơ trước.`

---

## 8. Đổi mật khẩu

- **Endpoint:** `POST /api/v1/auth/change-password`
- **Quyền hạn:** Tài khoản đã xác thực (đổi mật khẩu của chính mình; không có `@PreAuthorize`)
- **Mô tả:** Đổi mật khẩu khi đang đăng nhập; mọi token cũ của tài khoản bị vô hiệu, client phải đăng nhập lại.

### Request Body
```json
{
  "oldPassword": "Password@123",
  "newPassword": "NewPassword@123"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `oldPassword` | String | Có | Mật khẩu hiện tại |
| `newPassword` | String | Có | 6 - 100 ký tự, khác mật khẩu cũ |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Đổi mật khẩu thành công",
  "timestamp": "2026-11-05T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation; `INVALID_REQUEST` (400), mặc định `Dữ liệu yêu cầu không hợp lệ.`, được ghi đè thành `Mật khẩu mới phải khác mật khẩu cũ`.
- **HTTP 401 Unauthorized:** `INVALID_CREDENTIALS` (401), mặc định `Tên đăng nhập hoặc mật khẩu không đúng.`, được ghi đè thành `Mật khẩu cũ không đúng`; hoặc token không hợp lệ.
- **HTTP 403 Forbidden:** `DEMO_READ_ONLY` (4601): `Tài khoản demo chỉ xem.`
- **HTTP 404 Not Found:** `USER_NOT_FOUND` (404): `Không tìm thấy người dùng.`

---

## 9. Quên mật khẩu - Gửi mã OTP và liên kết đặt lại

- **Endpoint:** `POST /api/v1/auth/password/forgot`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Gửi email chứa cả mã OTP 6 chữ số (hiệu lực 10 phút, dùng một lần, đặt trong tiêu đề email để xem nhanh trên thông báo) và liên kết đặt lại mật khẩu dự phòng (hiệu lực 30 phút, dùng một lần). Luôn trả cùng một thông báo và `cooldownSeconds` dù email có tồn tại hay không. Email được cắt khoảng trắng và so khớp không phân biệt hoa/thường. Mỗi tài khoản áp dụng thời gian chờ gửi lại 60 giây (nếu gửi lại trong thời gian chờ, hệ thống không gửi mail mới, không hủy mã cũ và trả số giây còn lại); đồng thời giới hạn 5 lượt/giờ mỗi email, 20 lượt/giờ mỗi IP client (IP thật do Cloudflare gắn, chỉ tin khi kết nối đến từ loopback), và trần gửi email toàn hệ thống theo ngày (`auth.reset-mail.daily-cap`, mặc định `150` email/ngày — khi vượt trần hệ thống vẫn trả `200` đồng nhất nhưng không gửi email và ghi log `WARN` kèm mã băm email). Yêu cầu mới ngoài thời gian chờ sẽ vô hiệu hóa mã OTP, ticket và liên kết cũ của tài khoản đó. Với tài khoản demo (`is_demo = true`), hệ thống không tạo mã/token và không gửi email nhưng vẫn trả phản hồi thành công chung. Email được gửi bất đồng bộ sau khi giao dịch DB commit để tránh lộ độ trễ theo sự tồn tại của tài khoản.

### Request Body
```json
{
  "email": "customer01@fasearch.com"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `email` | String | Có | Email đã đăng ký tài khoản |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Nếu email đã đăng ký, mã đặt lại mật khẩu đã được gửi. Kiểm tra hộp thư (kể cả thư rác).",
  "result": {
    "cooldownSeconds": 60
  },
  "timestamp": "2026-12-01T15:30:00"
}
```

| Trường | Kiểu dữ liệu | Mô tả |
| :--- | :--- | :--- |
| `cooldownSeconds` | Integer | Số giây chờ trước khi được gửi lại email mới (mặc định `60`, hoặc số giây còn lại nếu đang trong thời gian chờ) |

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Email trống hoặc sai định dạng (validation, code `400`, message `Dữ liệu không hợp lệ.`).
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau`.

---

## 9b. Xác nhận mã OTP đặt lại mật khẩu

- **Endpoint:** `POST /api/v1/auth/password/otp/verify`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Đối chiếu mã OTP 6 chữ số (lưu bằng HMAC-SHA256 kèm salt riêng mỗi bản ghi, so sánh hằng số) theo email. Khi hợp lệ, mã OTP bị đánh dấu đã dùng và hệ thống trả về `resetTicket` dùng một lần (hiệu lực 10 phút) để gửi kèm vào `POST /api/v1/auth/password/reset`. Nhập sai tăng bộ đếm lỗi; sai 5 lần liên tiếp sẽ đốt mã (phải yêu cầu mã mới). Mọi trường hợp không hợp lệ (email không tồn tại, mã sai, hết hạn, đã đốt) trả cùng mã lỗi `PASSWORD_OTP_INVALID` (400) để không lộ trạng thái tài khoản. Giới hạn 15 lượt/giờ mỗi email và 40 lượt/giờ mỗi IP.

### Request Body
```json
{
  "email": "customer01@fasearch.com",
  "code": "123456"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Validation | Mô tả |
| :--- | :--- | :---: | :--- | :--- |
| `email` | String | Có | Định dạng Email | Email đã yêu cầu đặt lại mật khẩu |
| `code` | String | Có | Đúng 6 chữ số (`^\d{6}$`) | Mã OTP 6 chữ số nhận trong email |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Xác nhận mã thành công",
  "result": {
    "resetTicket": "b7f3c0d2e9...",
    "expiresInSeconds": 600
  },
  "timestamp": "2026-12-01T15:31:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation; `PASSWORD_OTP_INVALID` (400): `Mã xác nhận không đúng hoặc đã hết hạn.`
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau`.

---

## 10. Đặt lại mật khẩu bằng token hoặc resetTicket

- **Endpoint:** `POST /api/v1/auth/password/reset`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Đặt mật khẩu mới bằng token từ liên kết email hoặc `resetTicket` nhận từ `POST /api/v1/auth/password/otp/verify`; vô hiệu hóa toàn bộ mã OTP, `resetTicket` và liên kết cũ của tài khoản, tăng `token_version` (đăng xuất mọi phiên cũ) và gửi email thông báo đổi mật khẩu. Giới hạn 20 lượt/giờ mỗi IP.

### Request Body
```json
{
  "token": "b7f3c0d2e9...",
  "newPassword": "NewPassword@123"
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `token` | String | Có | Token trong liên kết email hoặc `resetTicket` từ bước xác nhận OTP |
| `newPassword` | String | Có | 6 - 100 ký tự |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Đặt lại mật khẩu thành công. Hãy đăng nhập bằng mật khẩu mới.",
  "timestamp": "2026-11-05T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation; `EMAIL_TOKEN_INVALID` (400): `Liên kết không hợp lệ hoặc đã hết hạn`.
- **HTTP 403 Forbidden:** `DEMO_READ_ONLY` (4601): `Tài khoản demo chỉ xem.`
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau`.

---

## 11. Gửi lại email xác thực

- **Endpoint:** `POST /api/v1/auth/email/verification-request`
- **Quyền hạn:** Tài khoản đã xác thực (không có `@PreAuthorize`)
- **Mô tả:** Gửi email xác thực (token hiệu lực 24 giờ, dùng một lần). Tài khoản đã xác thực vẫn trả `200` và không gửi lại; lỗi gửi email được ghi log và không làm yêu cầu thất bại. Giới hạn 5 lượt/giờ mỗi tài khoản và 20 lượt/giờ mỗi IP.

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Email xác thực đã được gửi. Kiểm tra hộp thư (kể cả thư rác).",
  "timestamp": "2026-11-05T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** `EMAIL_ADDRESS_MISSING` (400): `Tài khoản chưa có địa chỉ email`.
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** `DEMO_READ_ONLY` (4601): `Tài khoản demo chỉ xem.`
- **HTTP 404 Not Found:** `USER_NOT_FOUND` (404): `Không tìm thấy người dùng.`
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau`.

---

## 12. Xác thực email bằng token

- **Endpoint:** `POST /api/v1/auth/email/verify`
- **Quyền hạn:** `PUBLIC` (Không yêu cầu đăng nhập)
- **Mô tả:** Xác nhận token trong liên kết email, đánh dấu tài khoản đã xác thực email. Giới hạn 20 lượt/giờ mỗi IP.

### Request Body
```json
{
  "token": "b7f3c0d2e9..."
}
```

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `token` | String | Có | Token trong liên kết email |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Xác thực email thành công",
  "timestamp": "2026-11-05T15:30:00"
}
```

### Response Lỗi thường gặp
- **HTTP 400 Bad Request:** Validation; `EMAIL_TOKEN_INVALID` (400): `Liên kết không hợp lệ hoặc đã hết hạn`.
- **HTTP 429 Too Many Requests:** `TOO_MANY_REQUESTS` (429): `Bạn thao tác quá nhiều lần. Vui lòng thử lại sau`.

---

## 13. Thùng rác tài khoản đăng nhập (FR-04)

- **Endpoint:** `GET /api/v1/admin/trash/accounts`
- **Quyền hạn:** `SYSTEM_ADMIN` (API trả **HTTP 403** cho `OWNER`, `STAFF`)
- **Mô tả:** Danh sách tài khoản đã xóa mềm, mới xóa trước. Đọc bằng SQL gốc vì `@SQLRestriction("da_xoa = false")` ẩn các dòng này khỏi JPA. Phản hồi chỉ có tên đăng nhập, email, vai trò, trạng thái, người/thời điểm xóa và lý do — **không bao giờ** có mật khẩu, hash hay token. Dòng xóa trước khi có cột `ngay_xoa`/`nguoi_xoa` trả `deletedAt`/`deletedBy` là `null` (giao diện hiển thị "Không rõ").

### Query Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `page` | Integer | Không | Số trang (mặc định: `0`) |
| `size` | Integer | Không | Số bản ghi/trang (mặc định: `20`, tối đa `100`) |
| `sort` | String | Không | Tham số Pageable; truy vấn thùng rác dùng thứ tự xóa mới nhất |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh sách tài khoản đã xóa thành công",
  "result": {
    "content": [
      {
        "id": 92,
        "name": "qa_staff_trash",
        "status": "DELETED",
        "publicationStatus": null,
        "productId": null,
        "productName": null,
        "color": null,
        "size": null,
        "barcode": null,
        "parentDeleted": false,
        "phone": null,
        "email": "qa@example.com",
        "role": "STAFF",
        "linkedUsername": null,
        "linkedAccountStatus": null,
        "deletedAt": "2026-11-07T12:56:00",
        "deletedBy": "chapter5_admin",
        "deleteReason": "Dọn dữ liệu kiểm thử"
      }
    ],
    "pageNumber": 0,
    "pageSize": 20,
    "totalElements": 1,
    "totalPages": 1,
    "last": true
  },
  "timestamp": "2026-11-07T13:00:00"
}
```

### Response Lỗi thường gặp
- **HTTP 401 Unauthorized:** Chưa đăng nhập.
- **HTTP 403 Forbidden:** Không phải `SYSTEM_ADMIN` (kể cả `OWNER`, `STAFF`).

---

## 14. Khôi phục tài khoản đăng nhập (FR-04)

- **Endpoint:** `POST /api/v1/admin/trash/accounts/{id}/restore`
- **Quyền hạn:** `SYSTEM_ADMIN`
- **Mô tả:** Cập nhật có điều kiện `da_xoa = true` → `false` (kiểm tra đúng một dòng thay đổi) và xóa dấu vết xóa. Tài khoản trở lại với trạng thái **`INACTIVE`**: chưa đăng nhập được cho tới khi `SYSTEM_ADMIN` bật `ACTIVE` ở mục 6. `token_version` tăng thêm một lần nữa để mọi token cấp trước khi xóa không thể dùng lại sau khi bật. Từ chối khi còn hồ sơ nhân sự/khách hàng đang hoạt động liên kết, hoặc khi tên đăng nhập/email đã được tài khoản khác dùng.

### Path Params
| Tham số | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | Long | Có | Mã tài khoản |

### Response Thành công (HTTP 200 OK)
```json
{
  "success": true,
  "code": 200,
  "message": "Khôi phục tài khoản thành công",
  "result": true,
  "timestamp": "2026-11-07T13:05:00"
}
```

### Response Lỗi thường gặp
- **HTTP 403 Forbidden:** Không phải `SYSTEM_ADMIN`.
- **HTTP 404 Not Found:** `TRASH_ITEM_NOT_FOUND` (4407): mặc định `Không tìm thấy mục trong thùng rác`; service ghi đè `Không tìm thấy tài khoản này trong thùng rác.`
- **HTTP 409 Conflict:** `RESTORE_BLOCKED` (4406): mặc định `Không thể khôi phục đối tượng này`; `RESTORE_CONFLICT` (4405): mặc định `Không thể khôi phục vì dữ liệu đã trùng`. Message thực tế lần lượt: `Không thể khôi phục tài khoản vì còn <số> hồ sơ nhân sự hoặc khách hàng đang hoạt động liên kết.`, `Không thể khôi phục tài khoản: tên đăng nhập đã được một tài khoản khác sử dụng.`, hoặc `Không thể khôi phục tài khoản: email đã được một tài khoản khác sử dụng.`
- **Bản ghi chặn:** phản hồi 409 có thêm `blocker` `{ "kind", "id", "inTrash": false, "parentId": null }`: còn hồ sơ đang hoạt động → `EMPLOYEE` (ưu tiên) hoặc `CUSTOMER`; trùng tên đăng nhập hoặc email → `ACCOUNT`.

---

## 15. Phân quyền theo vai trò: danh mục quyền và cách kiểm tra

- **Quyền hạn:** Áp dụng cho mọi endpoint quản trị.
- **Mô tả:** Tài khoản có bốn tầng cố định (bảng `vai_tro`, ADR 0003): `OWNER` (Chủ cửa hàng), `SYSTEM_ADMIN` (Quản trị hệ thống), `STAFF` (nhân viên) và `CUSTOMER`. `OWNER` luôn có **mọi** quyền nghiệp vụ (không lưu, không sửa được). `SYSTEM_ADMIN` **không bao giờ** có quyền nghiệp vụ nào: bộ phân giải quyền bỏ qua mọi dòng lạ trong DB, và `PUT /api/v1/auth/roles/accounts/{accountId}` từ chối gán Vai trò cho tài khoản này. `STAFF` có hợp (union) quyền của các **Vai trò** (`roles`, `role_permissions`, `user_roles`; mục 16-18) do `OWNER` gán; mã lạ trong bảng bị bỏ qua. `CUSTOMER` không có quyền nào ở đây. Bộ lọc JWT đọc tầng tài khoản và các Vai trò được gán **mỗi request**, cấp authority `ROLE_<tầng>` và `PERM_<mã>`; đổi Vai trò hoặc quyền của Vai trò có hiệu lực ở request kế tiếp, không cần đăng nhập lại (token cũ vẫn hợp lệ). Lỗi đọc bảng quyền thì nhân viên không có quyền nào (đóng khi lỗi).

Danh mục mã quyền (nhóm → mã: nhãn):

| Nhóm | Mã | Nhãn |
| :--- | :--- | :--- |
| Đơn hàng | `ORDER_VIEW` | Xem đơn hàng |
| Đơn hàng | `ORDER_UPDATE_STATUS` | Chuyển trạng thái đơn |
| Đơn hàng | `ORDER_CANCEL` | Hủy đơn |
| Đơn hàng | `ORDER_COLLECT_CASH` | Ghi nhận thu tiền COD |
| Đơn hàng | `POS_USE` | Bán tại quầy (POS) |
| Khách hàng | `CUSTOMER_VIEW` / `CUSTOMER_CREATE` / `CUSTOMER_EDIT` / `CUSTOMER_DELETE` | Xem / Thêm / Sửa / Xóa khách hàng |
| Nhân sự | `EMPLOYEE_VIEW` / `EMPLOYEE_CREATE` / `EMPLOYEE_EDIT` / `EMPLOYEE_DELETE` | Xem / Thêm / Sửa / Xóa hồ sơ nhân sự |
| Sản phẩm | `PRODUCT_VIEW` | Xem sản phẩm, Draft và Barcode |
| Sản phẩm | `PRODUCT_EDIT` | Thêm, sửa sản phẩm, SKU, ảnh và Draft |
| Sản phẩm | `PRODUCT_DELETE` | Xóa sản phẩm và SKU |
| Sản phẩm | `PRODUCT_PUBLISH` | Publish, Unpublish và đồng bộ AI search |
| Sản phẩm | `PRODUCT_IMPORT` | Import sản phẩm (CSV, đường dẫn) |
| Sản phẩm | `CATEGORY_MANAGE` | Thêm, sửa, xóa danh mục |
| Sản phẩm | `REVIEW_MODERATE` | Xem, ẩn/hiện và phản hồi đánh giá |
| Sản phẩm | `CATALOG_ENRICH_REVIEW` | Duyệt, nhập và xếp hàng làm giàu thuộc tính danh mục |
| Sản phẩm | `TRANSLATION_EDIT` | Sửa và xếp hàng dịch sản phẩm |
| Tìm hàng & Báo giá | `SOURCING_HANDLE` / `QUOTE_APPROVE` | Xử lý yêu cầu tìm hàng / Duyệt báo giá ([api-sourcing.md](./api-sourcing.md)) |
| Kho | `INVENTORY_VIEW` | Xem tồn kho, phiếu và kiểm kê |
| Kho | `INVENTORY_RECEIPT_CREATE` | Tạo phiếu nhập, phiếu xuất |
| Kho | `STOCKTAKE_CREATE` | Tạo phiếu kiểm kê |
| Kho | `INVENTORY_RECONCILE` | Duyệt kiểm kê, đảo phiếu, sửa ngưỡng tồn. Quản lý cần được cấp quyền. |
| Khuyến mãi | `PROMOTION_VIEW` / `PROMOTION_MANAGE` | Xem / Tạo, sửa khuyến mãi và Voucher |
| Điểm | `LOYALTY_POLICY_VIEW` / `LOYALTY_POLICY_MANAGE` | Xem / Sửa chính sách điểm và hạng |
| Điểm | `LOYALTY_ADJUST` | Điều chỉnh điểm và tính lại điểm cho đơn (mặc định tắt) |
| Report | `AUDIT_VIEW` | Xem nhật ký hoạt động (mặc định tắt cho STAFF) |
| Report | `REPORT_VIEW` | Xem Report |
| Report | `DATA_EXPORT` | Export CSV |
| Thùng rác | `TRASH_VIEW` / `TRASH_RESTORE` | Xem / Khôi phục từ thùng rác |
| Vai trò | `ROLE_MANAGE` | Quản lý Vai trò nhân viên (mặc định chỉ `OWNER`) |

**Chỉ `SYSTEM_ADMIN` (OWNER và STAFF nhận 403):** tài khoản đăng nhập và tầng tài khoản (`/api/v1/auth/accounts/**`), tình trạng hệ thống & sao lưu/khôi phục (`/api/v1/admin/system/**`), tab tài khoản trong thùng rác (`/api/v1/admin/trash/accounts/**`).

**`SYSTEM_ADMIN` hoặc quyền nghiệp vụ:** nhật ký (`/api/v1/admin/audit/**`; `SYSTEM_ADMIN` chỉ thấy đối tượng `ACCOUNT`, `SYSTEM_BACKUP`, `AI_SYNC`; người có `AUDIT_VIEW` không thấy các đối tượng này), trạng thái và thử lại đồng bộ AI (`GET .../ai-sync`, `POST .../ai-sync/retry`).

**Chỉ `OWNER`:** ghi nhận số dư điểm ban đầu (`POST /api/v1/quan-tri/thanh-vien/mo-dau`), liên kết/gỡ liên kết tài khoản với hồ sơ nhân sự và khóa tài khoản khi xóa hồ sơ nhân sự hoặc khách hàng có tài khoản liên kết. `OWNER` không sửa, xóa hay khôi phục hồ sơ nhân sự của `SYSTEM_ADMIN`; `STAFF` (kể cả có mọi quyền) không sửa, xóa hay khôi phục hồ sơ của `OWNER` và `SYSTEM_ADMIN`.

Bảng endpoint → quyền. "KH hoặc" = endpoint dùng chung: khách hàng vẫn dùng được (chỉ dữ liệu của mình, logic sở hữu không đổi), nhân viên nội bộ cần quyền.

| Endpoint | Quyền |
| :--- | :--- |
| `GET /api/v1/orders`, `GET /api/v1/orders/{id}` | KH hoặc `ORDER_VIEW` |
| `PATCH /api/v1/orders/{id}/status` | `ORDER_UPDATE_STATUS` |
| `POST /api/v1/orders/{id}/cancel` | KH hoặc `ORDER_CANCEL` |
| `POST /api/v1/orders/pos/draft`, `POST /api/v1/orders/pos/{orderId}/quote`, `GET /api/v1/orders/pos/drafts` | `POS_USE` |
| `GET /api/v1/orders/pos/drafts/{id}`, `POST /api/v1/orders/pos/drafts/{id}/cancel`, `GET /api/v1/orders/pos/receipts/{id}`, `GET /api/v1/orders/pos/customers` | `POS_USE` |
| `GET /api/v1/products/pos-lookup`, `GET /api/v1/products/pos-search` | `POS_USE` |
| `POST /api/v1/payments/calculate` | KH hoặc `POS_USE` hoặc `ORDER_COLLECT_CASH` |
| `POST /api/v1/payments/process` | KH hoặc (đơn `POS-*`: `POS_USE`; đơn khác: `ORDER_COLLECT_CASH`, kiểm tra trong service) |
| `GET /api/v1/users/customers` | `CUSTOMER_VIEW` |
| `GET /api/v1/users/customers/{id}` | KH hoặc `CUSTOMER_VIEW` |
| `POST /api/v1/users/customers` | `CUSTOMER_CREATE` |
| `PUT/PATCH /api/v1/users/customers/{id}` | KH hoặc `CUSTOMER_EDIT` |
| `DELETE /api/v1/users/customers/{id}` | `CUSTOMER_DELETE` |
| `GET /api/v1/thanh-vien/khach-hang/{customerId}` | `CUSTOMER_VIEW` |
| `GET /api/v1/quan-tri/thanh-vien/khach-hang/{customerId}/lich-su` | `CUSTOMER_VIEW` |
| `GET /api/v1/users/employees`, `GET /api/v1/users/employees/{id}` | `EMPLOYEE_VIEW` |
| `POST /api/v1/users/employees` | `EMPLOYEE_CREATE` |
| `PUT/PATCH /api/v1/users/employees/{id}` | `EMPLOYEE_EDIT` |
| `DELETE /api/v1/users/employees/{id}` | `EMPLOYEE_DELETE` |
| `POST /api/v1/products`, `PUT/PATCH /api/v1/products/{id}` | `PRODUCT_EDIT` |
| `DELETE /api/v1/products/{id}`, `DELETE /api/v1/products/variants/{variantId}` | `PRODUCT_DELETE` |
| `POST /api/v1/products/{productId}/variants`, `PUT/PATCH /api/v1/products/variants/{variantId}` | `PRODUCT_EDIT` |
| `POST /api/v1/products/{id}/image`, `DELETE /api/v1/products/{id}/image` | `PRODUCT_EDIT` |
| `GET /api/v1/products/variants/{skuId}/barcode`, `GET .../barcode/image` | `PRODUCT_VIEW` |
| `GET /api/v1/products/variants/scan-lookup` | `INVENTORY_VIEW` |
| `GET /api/v1/products`, `GET /api/v1/products/{id}` (công khai; xem sản phẩm chưa Publish) | `PRODUCT_VIEW` |
| `POST /api/v1/admin/products/drafts`, `PUT/DELETE /api/v1/admin/products/drafts/{draftId}`, `POST .../drafts/{draftId}/images` | `PRODUCT_EDIT` |
| `GET /api/v1/admin/products/drafts`, `GET .../drafts/{draftId}`, `GET .../drafts/{draftId}/images/{fileName}` | `PRODUCT_VIEW` |
| `GET /api/v1/admin/products/{productId}/ai-sync` | `PRODUCT_VIEW` hoặc `SYSTEM_ADMIN` |
| `POST .../drafts/{draftId}/publish`, `POST /api/v1/admin/products/{productId}/unpublish` | `PRODUCT_PUBLISH` |
| `POST /api/v1/admin/products/{productId}/ai-sync/retry`, `POST /api/v1/admin/products/ai-sync/reindex` | `PRODUCT_PUBLISH` hoặc `SYSTEM_ADMIN` |
| `GET /api/v1/admin/catalog/taxonomy`, `GET .../catalog/ai-jobs`, `GET .../catalog/products/{productId}/attributes`, `GET .../catalog/products/{productId}/translations`, `GET /api/v1/admin/size-charts[/{id}]` | `PRODUCT_VIEW` |
| `PUT .../catalog/products/{productId}/attributes`, `POST .../attributes/{attributeCode}/accept`, `POST .../attributes/accept-all`, `POST .../products/{productId}/enrichment/enqueue`, `POST .../catalog/enrichment/import[/raw]` | `CATALOG_ENRICH_REVIEW` |
| `PUT .../catalog/products/{productId}/translations/{lang}`, `POST .../translations/enqueue`, `POST .../catalog/translations/enqueue-all` | `TRANSLATION_EDIT` |
| `POST/PUT/DELETE /api/v1/admin/size-charts[/{id}]` | `PRODUCT_EDIT` |
| `POST /api/v1/admin/products/import-url`, `POST /api/v1/admin/csv/products/import`, `GET /api/v1/admin/csv/products/template` | `PRODUCT_IMPORT` |
| `POST /api/v1/categories`, `PUT/PATCH/DELETE /api/v1/categories/{id}` | `CATEGORY_MANAGE` |
| `GET /api/v1/admin/reviews`, `PATCH /api/v1/admin/reviews/{reviewId}/visibility`, `PUT/DELETE /api/v1/admin/reviews/{reviewId}/reply` | `REVIEW_MODERATE` |
| `GET /api/v1/inventory/**` (tồn kho, phiếu nhập, phiếu xuất, kiểm kê) | `INVENTORY_VIEW` |
| `POST /api/v1/inventory/import-receipts`, `POST /api/v1/inventory/export-receipts` | `INVENTORY_VIEW` và `INVENTORY_RECEIPT_CREATE` |
| `POST /api/v1/inventory/stocktakes` | `INVENTORY_VIEW` và `STOCKTAKE_CREATE` |
| `POST /api/v1/inventory/stocktakes/{id}/decision`, `POST /api/v1/inventory/stock/{skuId}/threshold`, `POST /api/v1/inventory/import-receipts/{id}/reversal`, `POST /api/v1/inventory/export-receipts/{id}/reversal` | `INVENTORY_VIEW` và `INVENTORY_RECONCILE` |
| `GET /api/v1/khuyen-mai`, `GET /api/v1/khuyen-mai/{id}` | `PROMOTION_VIEW` |
| `POST /api/v1/khuyen-mai`, `PUT /api/v1/khuyen-mai/{id}`, `POST /api/v1/khuyen-mai/{id}/codes` | `PROMOTION_MANAGE` |
| `GET /api/v1/thanh-vien/chinh-sach`, `GET /api/v1/thanh-vien/chinh-sach/hang` | `LOYALTY_POLICY_VIEW` |
| `POST /api/v1/thanh-vien/chinh-sach`, `PUT .../chinh-sach/{policyId}`, `PUT .../chinh-sach/hang/{tierId}` | `LOYALTY_POLICY_MANAGE` |
| `POST /api/v1/quan-tri/thanh-vien/khach-hang/{customerId}/dieu-chinh`, `GET/POST /api/v1/quan-tri/thanh-vien/don-hang/{orderId}/tinh-lai-diem` | `LOYALTY_ADJUST` (controller và service) |
| `GET /api/v1/admin/audit`, `GET /api/v1/admin/audit/{id}` | `AUDIT_VIEW` hoặc `SYSTEM_ADMIN` (phạm vi riêng) |
| `GET /api/v1/admin/audit/export` | (`AUDIT_VIEW` và `DATA_EXPORT`) hoặc `SYSTEM_ADMIN` |
| `POST /api/v1/quan-tri/thanh-vien/mo-dau` | Chỉ `OWNER` |
| `/api/v1/auth/roles/**` (mục 16-18) | `ROLE_MANAGE` |
| `GET /api/v1/analytics/**` (revenue, top-products, inventory-movement, overview) | `REPORT_VIEW` |
| `GET /api/v1/admin/csv/products` | `DATA_EXPORT` và `PRODUCT_VIEW` |
| `GET /api/v1/admin/csv/stock` | `DATA_EXPORT` và `INVENTORY_VIEW` |
| `GET /api/v1/admin/csv/orders` | `DATA_EXPORT` và `ORDER_VIEW` |
| `GET /api/v1/admin/csv/customers` | `DATA_EXPORT` và `CUSTOMER_VIEW` |
| `GET /api/v1/admin/trash/{products,variants,categories,customers,employees}` | `TRASH_VIEW` |
| `POST /api/v1/admin/trash/{products,variants,categories,customers,employees}/{id}/restore` | `TRASH_RESTORE` (hồ sơ nhân sự của `SYSTEM_ADMIN` không khôi phục được; của `OWNER` chỉ `OWNER` khôi phục) |
| `GET /api/v1/admin/system/health`, `GET /api/v1/admin/system/backups`, `POST /api/v1/admin/system/backups`, `GET /api/v1/admin/system/backups/restore-status?operationId=…`, `GET /api/v1/admin/system/backups/{id}`, `GET /api/v1/admin/system/backups/{id}/download`, `POST /api/v1/admin/system/backups/{id}/restore`, `DELETE /api/v1/admin/system/backups/{id}` | Chỉ `SYSTEM_ADMIN` (xem [api-system.md](./api-system.md)) |

Tầng URL (`SecurityConfig`) kiểm tra theo `PERM_*` (không còn `hasAnyRole(ADMIN, STAFF)`): mỗi nhóm đường dẫn nghiệp vụ yêu cầu ít nhất một quyền tương ứng; `/api/v1/auth/accounts/**` (riêng `POST` và `PUT/PATCH` còn mở cho `OWNER`), `/api/v1/admin/system/**` và `/api/v1/admin/trash/accounts/**` yêu cầu `ROLE_SYSTEM_ADMIN`; `/api/v1/auth/roles/**` yêu cầu `PERM_ROLE_MANAGE`. `@PreAuthorize` ở từng endpoint kiểm tra lại quyền chi tiết.

---

### Thông báo đơn hàng — N1

| Endpoint | Quyền |
| :--- | :--- |
| GET `/api/v1/admin/notifications` | Ít nhất một ORDER_VIEW / RETURN_VIEW / INVENTORY_VIEW; từng sự kiện lọc theo VIEW tương ứng |
| POST `/api/v1/admin/notifications/{id}/read` | Như trên; chỉ read marker của tài khoản hiện tại và sự kiện được xem |
| GET/PUT `/api/v1/notifications/preferences` | CUSTOMER, tài khoản hiện tại |
| GET `/api/v1/notifications/favorites` | CUSTOMER, danh sách của mình |
| PUT `/api/v1/notifications/favorites/{productId}` | CUSTOMER, sản phẩm yêu thích của mình |

Không thêm permission code; xem [api-notification.md](./api-notification.md).

### Đổi/trả

| Endpoint | Quyền | Vai trò "Quản lý cửa hàng" |
| :--- | :--- | :--- |
| `GET /api/v1/returns/orders/{orderId}` | `CUSTOMER` | Chỉ CUSTOMER, đơn của mình |
| `POST /api/v1/returns` | `CUSTOMER` | Chỉ CUSTOMER, đơn của mình |
| `GET /api/v1/returns/{id}` | `CUSTOMER` | Chỉ CUSTOMER, đơn của mình |
| `GET /api/v1/returns/{id}/photos/{position}` | `CUSTOMER` | Chỉ CUSTOMER, đơn của mình |
| `GET /api/v1/admin/returns` | `RETURN_VIEW` | Bật |
| `GET /api/v1/admin/returns/{id}` | `RETURN_VIEW` | Bật |
| `GET /api/v1/admin/returns/{id}/photos/{position}` | `RETURN_VIEW` | Bật |
| `POST /api/v1/admin/returns/{id}/decision` | `RETURN_PROCESS` | Bật |
| `POST /api/v1/admin/returns/{id}/receive` | `RETURN_PROCESS` | Bật |
| `POST /api/v1/admin/returns/{id}/refund` | `RETURN_REFUND` | Tắt |

---

---

## 16. Danh mục quyền và danh sách Vai trò

Các endpoint `/api/v1/auth/roles/**` yêu cầu `PERM_ROLE_MANAGE` (mặc định chỉ `OWNER`). `SYSTEM_ADMIN` và `STAFF` không có quyền này nhận **HTTP 403**. Thay đổi Vai trò được ghi vào nhật ký hoạt động (trigger `capture_activity` trên `roles`, `role_permissions`, `user_roles`; đối tượng `ROLE`, `ROLE_PERMISSION`, `USER_ROLE`, kèm người thao tác).

### 16.1 Danh mục quyền

`ROLE_MANAGE` là quyền chỉ của `OWNER`: không có trong danh mục này, bị từ chối (`400 INVALID_REQUEST`) khi tạo/sửa Vai trò, và bị bỏ qua cho `STAFF` dù còn dòng cũ trong DB. Người không phải `OWNER` không tự đổi Vai trò của chính mình (`403`).

- **Endpoint:** `GET /api/v1/auth/roles/permissions-catalog`
- **Mô tả:** Danh mục quyền theo nhóm (mục 15), dùng để dựng bảng tích chọn.

```json
{
  "success": true,
  "code": 200,
  "message": "Lấy danh mục quyền thành công",
  "result": [
    {
      "code": "ORDERS",
      "label": "Đơn hàng",
      "permissions": [{ "code": "ORDER_VIEW", "label": "Xem đơn hàng" }]
    }
  ],
  "timestamp": "2026-12-08T09:00:00"
}
```

### 16.2 Danh sách và chi tiết Vai trò

- **Endpoint:** `GET /api/v1/auth/roles` và `GET /api/v1/auth/roles/{id}`
- **Mô tả:** Trả mọi Vai trò (kể cả 4 vai trò mẫu `isTemplate = true`: "Kinh doanh", "Vận hành / Kho", "Kế toán", "Nội dung").

| Trường | Kiểu | Mô tả |
| :--- | :--- | :--- |
| `id` | Long | Mã Vai trò |
| `name` | String | Tên (duy nhất, không phân biệt hoa/thường) |
| `description` | String | Mô tả, có thể `null` |
| `isTemplate` | Boolean | `true` với vai trò mẫu (vẫn sửa và xóa được) |
| `permissions` | String[] | Mã quyền theo thứ tự danh mục |
| `assignedAccountCount` | Long | Số tài khoản đang được gán |
| `createdAt`, `updatedAt` | Instant | Thời điểm tạo, cập nhật |

- **Lỗi:** `403` thiếu `ROLE_MANAGE`; `404 ROLE_NOT_FOUND` (`Không tìm thấy vai trò.`).

---

## 17. Tạo, sửa, xóa Vai trò

### 17.1 Tạo Vai trò

- **Endpoint:** `POST /api/v1/auth/roles` (HTTP 201)
- **Quyền hạn:** `ROLE_MANAGE`

```json
{ "name": "Kế toán kho", "description": "Xem báo cáo và tồn kho", "fromTemplateId": 3, "permissions": ["REPORT_VIEW", "INVENTORY_VIEW"] }
```

| Trường | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `name` | String | Có | 2-100 ký tự, không trùng tên khác |
| `description` | String | Không | Tối đa 500 ký tự |
| `fromTemplateId` | Long | Không | Sao chép quyền từ Vai trò này khi không gửi `permissions`; bản sao luôn có `isTemplate = false` |
| `permissions` | String[] | Không | Tối đa 200 mã thuộc danh mục; bỏ trống và không có `fromTemplateId` thì tạo Vai trò rỗng |

- **Lỗi:** `400 INVALID_REQUEST` (tên rỗng/quá dài, mã quyền không hợp lệ); `404 ROLE_NOT_FOUND` (mẫu không tồn tại); `409 DATA_CONFLICT` (`Tên vai trò đã tồn tại.`).

### 17.2 Sửa Vai trò

- **Endpoint:** `PUT /api/v1/auth/roles/{id}`; body `{ "name", "description", "permissions" }` (`permissions` bắt buộc, thay toàn bộ). Có hiệu lực ở request kế tiếp của mọi nhân viên đang giữ Vai trò.

### 17.3 Xóa Vai trò

- **Endpoint:** `DELETE /api/v1/auth/roles/{id}`; xóa luôn các dòng gán (`ON DELETE CASCADE`), nhân viên mất quyền của Vai trò ở request kế tiếp.

---

## 18. Gán Vai trò cho nhân viên

- **Quyền hạn:** `ROLE_MANAGE`.
- `GET /api/v1/auth/roles/staff-accounts?keyword=&unlinked=` trả danh sách tài khoản `STAFF` kèm Vai trò (`accountId`, `username`, `status`, `employeeId`, `employeeName`, `roles[{id,name}]`, `effectivePermissions`). Phiên demo: không lọc theo từ khóa và `effectivePermissions` rỗng.
- `GET /api/v1/auth/roles/accounts/{accountId}` trả cùng cấu trúc cho một tài khoản `STAFF`.
- `PUT /api/v1/auth/roles/accounts/{accountId}` với `{ "roleIds": [1, 3] }` thay toàn bộ Vai trò của tài khoản (danh sách rỗng gỡ hết).
- **Lỗi:** `403 ACCESS_DENIED` (`Không thể gán vai trò hoặc quyền nghiệp vụ cho tài khoản Quản trị hệ thống.`) khi tài khoản đích là `SYSTEM_ADMIN`; `400 INVALID_REQUEST` khi tài khoản đích là `OWNER`/`CUSTOMER` (`Chỉ gán được vai trò cho tài khoản nhân viên.`) hoặc `roleIds` không hợp lệ; `404 ROLE_NOT_FOUND`/`ACCOUNT_NOT_FOUND`.
- `GET /api/v1/auth/my-info` và `GET /api/v1/users/employees` trả thêm `assignedRoles` `[{id,name}]` cho tài khoản `STAFF`.

### Di chuyển dữ liệu V60

`V60__two_tier_roles.sql`: `SYSTEM_ADMIN` thành `SYSTEM_ADMIN`; thêm `OWNER`; tạo `roles`, `role_permissions`, `user_roles`; seed 4 Vai trò mẫu; mọi tài khoản `STAFF` hiện có được gán Vai trò "Quản lý cửa hàng" chứa đúng bộ quyền `quyen_vai_tro` cũ của `STAFF`. Không có tài khoản `OWNER` sau migration: `SYSTEM_ADMIN` tạo tài khoản `OWNER` (mục 5). Bảng cũ `quyen_vai_tro` được giữ, không còn được đọc. Chủ cửa hàng mẫu `owner` không còn là migration Flyway: `DemoOwnerSeeder` (script `db/seed-demo-owner/demo_owner.sql`) chỉ chạy khi `FASEARCH_SEED_DEMO_OWNER=true` (mặc định `false`), idempotent và chỉ chèn khi tài khoản mẫu `admin` còn mật khẩu seed.

---

## 19. Chế độ chỉ xem cho tài khoản demo (`DEMO_READ_ONLY`)

- **Đánh dấu phía máy chủ:** Cột `tai_khoan.is_demo` (`BOOLEAN NOT NULL DEFAULT FALSE`, Flyway `V38__demo_account_flag.sql`) đặt `TRUE` cho `demo_customer` và `demo_manager`. `RolePermissionResolver.authoritiesOf` cấp thêm authority `DEMO_READONLY` trên từng request.
- **Mã lỗi kinh doanh:** `ErrorCode.DEMO_READ_ONLY` (`code: 4601`, `errorCode: "DEMO_READ_ONLY"`, `message: "Tài khoản demo chỉ xem."`, **HTTP 403 Forbidden**).
- **Ví dụ phản hồi HTTP 403 Forbidden:**
```json
{
  "success": false,
  "code": 4601,
  "errorCode": "DEMO_READ_ONLY",
  "message": "Tài khoản demo chỉ xem.",
  "timestamp": "2026-11-26T17:15:00"
}
```
- **Bộ lọc `DemoReadOnlyFilter` (chạy sau `JwtAuthenticationFilter`):**
  - Cho phép `GET`, `HEAD`, `OPTIONS` — **trừ** các đường dẫn nhạy cảm/xuất dữ liệu (`/api/v1/admin/csv/**`, `/api/v1/admin/audit/**`, `/api/v1/admin/system/**` ngoài `GET /health` và `GET /backups`, ảnh đổi trả `/api/v1/admin/returns/{id}/photos/**` và `/api/v1/returns/{id}/photos/**`) bị chặn 403 `DEMO_READ_ONLY`; đường dẫn được so cả dạng gốc lẫn dạng đã giải mã `%xx`, chữ thường, gộp `/`.
  - Chặn mọi `POST`, `PUT`, `PATCH`, `DELETE`, **trừ** allowlist sau:
    - Đăng nhập: `POST /api/v1/auth/login` (đăng xuất do BFF tự xóa cookie, không gọi BE). Allowlist so khớp chính xác; đường dẫn có `%`, `\`, `//` hoặc `/.` luôn bị chặn.
    - Tính toán không ghi DB: `POST /api/v1/search/{text,image,multimodal}` (áp dụng giới hạn riêng theo IP 30/giờ, 100/ngày), `POST /api/v1/cart/quote`, `POST /api/v1/orders/calculate-shipping-fee`, `POST /api/v1/payments/calculate`, `POST /api/v1/orders/pos/{orderId}/quote`.
- **Giỏ hàng và yêu thích của `demo_customer`:** Các thao tác ghi trả HTTP 403 `DEMO_READ_ONLY`. API đọc trả giỏ hàng, danh sách yêu thích và cảnh báo yêu thích rỗng. Giao diện lưu giỏ hàng và yêu thích demo trên trình duyệt. Báo giá nhận các cặp SKU và số lượng từ giỏ cục bộ qua `demoItems`, không đọc giỏ dùng chung. Đặt hàng và thanh toán trả HTTP 403 `DEMO_READ_ONLY`. Xem [báo giá giỏ hàng](./api-order.md).
- **Bảo vệ mật khẩu & email (C1):** `change-password`, `password/reset`, `email/verification-request`, `email/verify` đều từ chối `DEMO_READ_ONLY` ở tầng service; `password/forgot` bỏ qua âm thầm với email của tài khoản demo.
- **Chống khóa chéo (H1):** `LoginAttemptGuard` chỉ đếm lần đăng nhập sai theo IP client cho tài khoản demo. BFF chuyển `CF-Connecting-IP` từ Cloudflare cho đăng nhập, đặt lại mật khẩu và xác minh email. Backend dùng địa chỉ kết nối để kiểm tra hop loopback trước khi nhận header này.
- **Che PII cho tài khoản demo (H2):** `DemoPiiMasker` che dữ liệu của người dùng khác trong `CustomerRes`, `EmployeeRes`, `OrderRes`, `OrderDetailRes`, phản hồi `ReturnService` và `TrashItemRes` (tên giữ chữ đầu mỗi từ + `***`, SĐT giữ 3 đầu + 3 cuối, email `a***@domain`, địa chỉ giữ phường/quận/tỉnh và thay số nhà/đường bằng `***`, CCCD thay bằng `************`, xóa `dob` và tọa độ giao hàng; không che dữ liệu thuộc chính tài khoản đang xem). Cũng che tên đăng nhập liên kết của nhân sự (`EmployeeRes.username`, `TrashItemRes.linkedUsername`) và tên khách trong `topCustomers` của `GET /api/v1/analytics/overview`.
- Danh sách và chi tiết khách hàng bỏ `accumulatePoint` của người khác trong phiên demo. API xem số dư khách hàng, sổ cái điểm và xem trước tính lại điểm trả HTTP 403 `DEMO_READ_ONLY` cho tài khoản demo có quyền tương ứng. Báo giá POS và tính tiền cũng trả lỗi này khi tài khoản vận hành demo dùng đơn có khách hàng liên kết. Đơn khách lẻ vẫn hỗ trợ xem trước. Xem [API khách hàng](./api-user.md) và [API thanh toán](./api-payment.md).
- Chi tiết trả hàng demo giữ trạng thái, dòng hàng, số tiền và thời điểm. Phản hồi ẩn ghi chú, tài khoản người xử lý, thông tin đối soát hoàn tiền và vị trí ảnh. Chi tiết trả hàng quản trị cũng ẩn phần điểm thiếu khi thu hồi. Đơn của khách khác và chứng từ kho ẩn ghi chú tự do. Nhật ký hoạt động chỉ mở với tài khoản vận hành được cấp quyền.
- **Tìm kiếm không thành kênh dò PII (H2):** với tài khoản demo, từ khóa của danh sách khách (`GET /api/v1/users/customers?keyword=`), đơn (`keyword`, `customerPhone`), đổi trả (`q`) và nhân sự (`keyword`) không còn khớp chuỗi con trên dữ liệu đã che: từ khóa toàn chữ số chỉ khớp **đúng cả** SĐT 9–11 số (giữ luồng tra khách ở POS); từ khóa chữ chỉ khớp **nguyên từ** trong họ tên; từ khóa có `@`, ký tự đại diện hoặc lẫn chữ số không khớp khách nào. Không bao giờ khớp email hay CCCD. Mã đơn vẫn tìm theo chuỗi con. Tài khoản không phải demo giữ nguyên hành vi.
- **Sắp xếp danh sách có danh sách trắng.** Danh sách tài khoản, khách hàng, nhân viên, đơn hàng, tồn kho, phiếu nhập, phiếu xuất và kiểm kê chỉ chấp nhận các trường sắp xếp đã công bố. Khi không còn trường hợp lệ, API dùng thứ tự mặc định. Phiên demo được sắp theo `id`, theo `orderDate` trên đơn hàng và theo `createdAt` trên phiếu nhập, phiếu xuất và kiểm kê. Danh sách tồn kho cũng cho phép `availableStock`, `physicalStock`, `reservedStock` và `minThreshold`.
