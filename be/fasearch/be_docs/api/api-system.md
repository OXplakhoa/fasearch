# TÀI LIỆU API: QUẢN TRỊ HỆ THỐNG

Các endpoint dùng tiền tố `/api/v1/admin/system`. Chúng yêu cầu `ROLE_SYSTEM_ADMIN` (`OWNER` và `STAFF` nhận 403). `GET /health` trả thêm `technicalCounts` (`failedPayments`, `aiSyncPending`, `aiSyncFailed`: chỉ số đếm kỹ thuật, không có nội dung đơn hàng hay số tiền), ngoại trừ `GET /backups/restore-progress`, vốn dùng khóa của tác vụ. Phiên demo chỉ đọc được `/health` và `/backups`.

## 1. Tình trạng hệ thống

- **Endpoint:** `GET /health`
- **Thành công:** `200 OK`
- **Kết quả:** `checkedAt`, `host` (CPU, RAM, đĩa), `jvm` (heap, uptime), `app` (phiên bản, thời gian build, Flyway), `services` (trạng thái và độ trễ PostgreSQL, AI Search, Qdrant), `integrations` (trạng thái cấu hình Brevo, Stripe, VNPay).
- `host.cpuLoadPercent` là `-1` khi chưa đủ mẫu CPU hoặc hệ điều hành chưa cung cấp số liệu. `app.buildTime` dùng thời gian build đã cấu hình hoặc metadata hợp lệ. Trường này là chuỗi rỗng khi thiếu thời gian thực.
- Mỗi phần tử `services` có `detailCode` để giao diện dịch nội dung. `HTTP_STATUS` kèm `httpStatus`. `QDRANT_COLLECTION` kèm `collection` và `points`. Các mã còn lại là `PROBE_OK`, `UNEXPECTED_PROBE`, `UNREACHABLE`, `UNHEALTHY_PAYLOAD` và `AI_UNREACHABLE`.
- Stripe chỉ báo đã cấu hình khi checkout dùng cấu hình `test` hợp lệ. VNPay chỉ báo đã cấu hình khi checkout dùng cấu hình `sandbox` hợp lệ. API không gọi nhà cung cấp thanh toán khi kiểm tra sức khỏe.

## 2. Sao lưu

| Endpoint | Thành công | Mô tả |
|---|---|---|
| `GET /backups` | `200 OK` | Danh sách mới nhất trước. |
| `POST /backups` | `202 Accepted` | Xếp hàng sao lưu thủ công. Gửi UUID trong header `Idempotency-Key`. Gửi lại cùng UUID để nhận cùng ID, kể cả khi lần trước đã hoàn tất. |
| `GET /backups/{id}` | `200 OK` | Xem trạng thái tác vụ theo ID. |
| `GET /backups/{id}/download` | `200 OK` | Tải tệp `.dump` hoàn tất. |
| `DELETE /backups/{id}` | `200 OK` | Xóa bản sao lưu đủ điều kiện. |

`POST /backups`, `GET /backups/{id}` và từng phần tử của `GET /backups` dùng cùng cấu trúc:

```json
{
  "id": 14,
  "fileName": "fasearch-manual-20261130-081520-a4f19c2e.dump",
  "createdAt": "2026-11-30T08:15:20Z",
  "completedAt": "2026-11-30T08:15:25Z",
  "sizeBytes": 48731240,
  "createdBy": "backup-operator",
  "kind": "MANUAL",
  "status": "COMPLETED",
  "errorSummary": null,
  "deletable": true,
  "restorable": true
}
```

- `kind` là `MANUAL`, `AUTO` hoặc `PRE_RESTORE`. `status` là `RUNNING`, `COMPLETED` hoặc `FAILED`.
- `errorSummary` chỉ chứa mã lỗi. Bản sao lưu thiếu tệp hiển thị `FAILED / ARCHIVE_MISSING`. Bản sao lưu trước V55 vẫn có thể tải xuống nếu tệp hợp lệ và trả `restorable: false` vì thiếu dữ liệu đối chiếu hồ sơ.
- Danh sách demo trả `createdBy: null`, `deletable: false`, `restorable: false` và mã `BACKUP_FAILED` khi có lỗi.
- Tác vụ khác đang giữ quyền sao lưu hoặc khôi phục trả `409 DATA_CONFLICT`. Xóa bản `RUNNING` hoặc bản `PRE_RESTORE` khả dụng mới nhất trả `409 DELETE_NOT_ALLOWED`. Mã `AUDIT_FAILED` báo lỗi ghi nhật ký.
- `AUTO` mặc định tắt. Khi bật, lịch mặc định là 03:00 theo múi giờ máy chủ và giữ 7 bản `AUTO` hoàn tất gần nhất.

## 3. Khôi phục

- **Endpoint:** `POST /backups/{id}/restore`
- **Request:** `{"password":"<mật khẩu SYSTEM_ADMIN hiện tại>","confirmText":"RESTORE"}`
- **Header:** `Idempotency-Key` là UUID v4. Giữ cùng khóa khi gửi lại yêu cầu. Khóa gắn với tài khoản quản trị và bản sao lưu đích.
- **Thành công:** `202 Accepted`, gồm trạng thái tác vụ. Gửi lại cùng khóa trả cùng tác vụ, kể cả khi tác vụ đã kết thúc. Gửi khóa cho tài khoản hoặc bản sao lưu khác trả `409 DATA_CONFLICT`.
- **Lỗi thường gặp:** `400 RESTORE_PASSWORD_INVALID`, `401 UNAUTHORIZED`, `403 DEMO_READ_ONLY`, `404 RESOURCE_NOT_FOUND`, `409 DATA_CONFLICT` và `409 RESTORE_DISABLED`.
- `fasearch.backup.restore-enabled` lấy từ `FASEARCH_RESTORE_ENABLED`, mặc định `false`. Khi tắt, API từ chối tạo tác vụ trước khi tạm dừng hệ thống. Sao lưu, tải xuống và kiểm tra tình trạng vẫn hoạt động.
- `GET /backups/restore-progress` nhận khóa trên qua header `X-Restore-Status-Key`. Endpoint trả trạng thái ngay cả trong lúc bảo trì hoặc sau khi JWT hết hiệu lực. Gửi khóa qua header và giữ khóa trong phiên trình duyệt. Endpoint trả `401` khi thiếu khóa, `404` khi chưa có tác vụ, và `403` nếu gửi kèm `Authorization`. `GET /backups/restore-status?operationId=<uuid>` dùng phiên quản trị và hoạt động ngoài thời gian bảo trì.

```json
{
  "state": "FAILED",
  "operationId": "0c77c987-ff75-4aee-935c-c7b996d31f55",
  "targetBackupId": 14,
  "targetFileName": "fasearch-manual-20261130-081520-a4f19c2e.dump",
  "preRestoreBackupId": null,
  "preRestoreFileName": null,
  "phase": "PREFLIGHT",
  "startedAt": "2026-11-30T08:19:00Z",
  "finishedAt": "2026-11-30T08:19:02Z",
  "errorCode": "PAYMENTS_CHANGED",
  "paymentOrderIds": [42, 43],
  "paymentConflictCount": 2
}
```

`state` là `RUNNING`, `COMPLETED` hoặc `FAILED`. `phase` là `DRAINING`, `PREFLIGHT`, `PRE_RESTORE_BACKUP`, `RESTORING_DATABASE`, `RECONCILING` hoặc `COMPLETED`. Khi lỗi, `phase` giữ bước gặp lỗi.

### Trình tự khôi phục

1. Giữ quyền xử lý tác vụ. Kiểm tra giao dịch nhà cung cấp đang mở và hoàn tiền chưa đối soát. Tạm dừng yêu cầu mới và công việc nền rồi đợi công việc đã bắt đầu kết thúc. Kiểm tra lại giao dịch và hoàn tiền sau khi hệ thống đã dừng.
2. Kiểm tra SHA-256, giải mã toàn bộ archive bằng `pg_restore` và đối chiếu lịch sử Flyway cùng định nghĩa schema. Đối chiếu bao gồm giá trị mặc định, ràng buộc, chỉ mục, trigger, hàm và view.
3. So sánh dữ liệu thanh toán và liên kết hồ sơ tài khoản với snapshot của bản sao lưu. `PROFILE_LINKS_CHANGED` bảo vệ liên kết hồ sơ khách hàng và nhân viên. `PAYMENTS_CHANGED`, `OPEN_PROVIDER_PAYMENTS` và `REFUNDS_UNRESOLVED` trả tối đa 50 ID đơn cùng tổng số xung đột. Giá trị `0` là giao dịch chưa gắn với đơn hàng.
4. Tạo và ghi nhật ký bản `PRE_RESTORE`. Ghi lại quyền và thông tin xác thực hiện tại. Đổi phiên bản phiên đăng nhập và đánh dấu tác vụ trong `fasearch_system.restore_control`.
5. Dùng `pg_restore --clean --if-exists --exit-on-error --no-owner --no-privileges` để tạo tệp SQL tạm. Chạy tệp bằng `psql --single-transaction` với `ON_ERROR_STOP=1` và chèn biên nhận vào `fasearch_system.restore_commit_receipt` trong cùng giao dịch. Schema `fasearch_system` nằm ngoài archive và giữ catalog, nhật ký chỉ ghi thêm, trạng thái tác vụ, trạng thái điều khiển và ý định hoàn tiền.
6. Xác nhận kết quả bằng biên nhận. Làm mới pool và cache. Áp lại mật khẩu, trạng thái, vai trò, token version, cờ demo và quyền hiện tại. Vô hiệu hóa tài khoản chỉ có trong archive. Xóa token email cũ rồi mở lại hệ thống.

Trong thời gian bảo trì, VNPay IPN nhận HTTP `200` với `RspCode: "99"` để thử gửi lại. Stripe webhook và các yêu cầu thông thường nhận `503 RESTORE_MAINTENANCE` với `Retry-After: 10`. [VNPay IPN](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), [Stripe webhook retries](https://docs.stripe.com/webhooks#automatic-retries).

Trình duyệt tiếp tục đọc trạng thái bằng khóa tác vụ. Quản trị viên đăng nhập lại để làm việc sau khi phiên bản JWT thay đổi.

### Vận hành và phục hồi sau gián đoạn

- Đặt `FASEARCH_BACKUP_DIR` trên đĩa bền vững của Linux. Tài khoản dịch vụ sở hữu thư mục `0700` và các tệp `0600`. Giữ tệp `restore-control-id` cùng thư mục khi đổi máy. Nếu thư mục mất hoặc bị thay thế sau khi ghép nối, ứng dụng khởi động ở chế độ bảo trì. `FASEARCH_PSQL_BIN` mặc định là `/usr/bin/psql`.
- Chỉ dùng khôi phục trực tuyến khi một tiến trình FaSearch là nguồn duy nhất ghi vào cơ sở dữ liệu. Dừng các instance khác và công việc viết SQL ngoài ứng dụng trước khi bắt đầu.
- Bản sao lưu lưu PostgreSQL. Sao lưu ảnh tải lên và dữ liệu dịch vụ ngoài PostgreSQL theo quy trình riêng. Sao lưu schema `fasearch_system` riêng khi bảo vệ toàn bộ máy chủ hoặc cơ sở dữ liệu khỏi mất dữ liệu.
- Khi kết quả chưa xác nhận, quá hạn hoặc đối chiếu sau replay thất bại, hàng `fasearch_system.restore_control` giữ hệ thống đóng qua lần khởi động lại. Đọc trạng thái tác vụ để lấy ID bản `PRE_RESTORE`. Kiểm tra biên nhận và phiên PostgreSQL `fasearch-restore-<uuid>` trước khi phục hồi.
- Khi cần khôi phục ngoại tuyến, dừng ứng dụng và phát lại bản `PRE_RESTORE` trong một giao dịch. Xác minh schema, Flyway, dữ liệu thanh toán và thông tin xác thực. Giữ `store_id` và `session_epoch`. Sau khi xác minh, đặt `operation_id` về `NULL` trước khi khởi động lại. Có thể xóa các bảng tạm `fasearch_system.restore_accounts`, `restore_permissions` và `restore_account_sequence` sau khi hoàn tất đối chiếu.
