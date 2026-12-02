# TÀI LIỆU API: MODULE RETURN ORDER (ĐỔI / TRẢ HÀNG)

Luồng trả hàng và hoàn tiền R1 hiện được triển khai trong module `returns`. Đặc tả endpoint, quyền, request/response và quy tắc tiền/kho/điểm: [api-return.md](./api-return.md). Chưa có luồng tự động đổi sang một SKU khác và tính chênh lệch; khách mua bằng đơn mới. Hủy đơn đang giao (`FAILED_DELIVERY`) hoặc hủy đơn đã thanh toán trước khi giao (`PAID_CANCELLATION`) tạo sẵn một yêu cầu hoàn tiền trạng thái `RECEIVED` cho toàn bộ số tiền đã thu; xem [api-order.md mục 11](./api-order.md) và [api-return.md mục 10](./api-return.md). Khi nhận hàng trả, nhân viên phải chọn rõ số lượng nhập lại bán được cho từng dòng, phần còn lại là hàng hỏng ([api-return.md mục 9](./api-return.md)).

### Scope

This workflow handles returns and refunds. It does not create replacement orders or exchange SKUs.
