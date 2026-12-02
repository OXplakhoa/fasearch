package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.modules.auth.dto.response.AccountInfoRes;
import com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptDetailRes;
import com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptItemRes;
import com.springboot.fasearch.modules.order.dto.response.OrderCustomerRes;
import com.springboot.fasearch.modules.order.dto.response.OrderDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.review.dto.response.ReviewRes;
import com.springboot.fasearch.modules.trash.dto.response.TrashItemRes;
import com.springboot.fasearch.modules.user.dto.response.CustomerRes;
import com.springboot.fasearch.modules.user.dto.response.EmployeeRes;

class DemoPiiMaskerTest {

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static void loginDemoManager() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "demo_manager",
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
    }

    private static void loginDemoCustomer() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "demo_customer",
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"),
                                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
    }

    private static void loginNormalStaff() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "real_staff",
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"))));
    }

    @Test
    void accountIdentifiersAreMaskedForOtherAccountsOnly() {
        AccountInfoRes account = AccountInfoRes.builder().username("Khách lẻ").email("buyer@example.invalid").build();
        loginNormalStaff();
        DemoPiiMasker.maskAccount(account, "Khách lẻ");
        assertEquals("Khách lẻ", account.getUsername());
        assertEquals("buyer@example.invalid", account.getEmail());

        loginDemoManager();
        AccountInfoRes self = AccountInfoRes.builder().username("demo_manager").email("demo@example.invalid").build();
        DemoPiiMasker.maskAccount(self, "demo_manager");
        assertEquals("demo_manager", self.getUsername());
        assertEquals("demo@example.invalid", self.getEmail());

        DemoPiiMasker.maskAccount(account, "Khách lẻ");
        assertEquals("K***", account.getUsername());
        assertEquals("b***@example.invalid", account.getEmail());
    }

    @Test
    void primitiveMaskingRulesMatchContract() {
        assertEquals("N*** V*** A***", DemoPiiMasker.maskName("Nguyễn Văn An"));
        assertEquals("Đ***", DemoPiiMasker.maskName("Đỗ"));
        assertEquals("Khách lẻ", DemoPiiMasker.maskName("Khách lẻ"));
        assertEquals("098****321", DemoPiiMasker.maskPhone("0987654321"));
        assertEquals("a***@gmail.com", DemoPiiMasker.maskEmail("alice@gmail.com"));
        assertEquals("***@example.invalid", DemoPiiMasker.maskEmail("\"a@private-name\"@example.invalid"));
        assertEquals("***, Phường Bến Nghé, Quận 1, TP.HCM",
                DemoPiiMasker.maskAddress("123 Lê Lợi, Phường Bến Nghé, Quận 1, TP.HCM"));
        assertEquals("***", DemoPiiMasker.maskAddress("123 Lê Lợi"));
        assertEquals("Bán tại quầy (POS)", DemoPiiMasker.maskAddress("Bán tại quầy (POS)"));
        assertEquals("************", DemoPiiMasker.maskCccd("079095001234"));
    }

    @Test
    void masksCustomerEmployeeOrderReturnAndTrashForDemoManager() {
        loginDemoManager();

        CustomerRes customer = CustomerRes.builder()
                .id(10L).firstName("Văn An").lastName("Nguyễn")
                .phoneNumber("0901234567").dob(LocalDate.of(1995, 5, 1))
                .address("123 Lê Lợi, Quận 1, TP.HCM")
                .accumulatePoint(321)
                .deliveryLatitude(10.77).deliveryLongitude(106.70)
                .build();
        DemoPiiMasker.maskCustomer(customer, "real_customer");
        assertEquals("V*** A***", customer.getFirstName());
        assertEquals("N***", customer.getLastName());
        assertEquals("090****567", customer.getPhoneNumber());
        assertEquals("***, Quận 1, TP.HCM", customer.getAddress());
        assertNull(customer.getAccumulatePoint());
        assertNull(customer.getDob());
        assertNull(customer.getDeliveryLatitude());
        assertNull(customer.getDeliveryLongitude());

        EmployeeRes employee = EmployeeRes.builder()
                .id(2L).firstName("Thị Bình").lastName("Trần")
                .avatar("https://cdn.example.com/emp.jpg")
                .phoneNumber("0912345678").cccd("079099001122")
                .dob(LocalDate.of(1992, 1, 2)).address("45 Nguyễn Huệ, Quận 1, TP.HCM")
                .build();
        DemoPiiMasker.maskEmployee(employee, "real_staff");
        assertNull(employee.getAvatar());
        assertEquals("T*** B***", employee.getFirstName());
        assertEquals("T***", employee.getLastName());
        assertEquals("091****678", employee.getPhoneNumber());
        assertEquals("************", employee.getCccd());
        assertEquals("***, Quận 1, TP.HCM", employee.getAddress());
        assertNull(employee.getDob());

        OrderRes order = OrderRes.builder()
                .orderId(5L).customerName("Lê Hoàng").customerPhone("0938112233")
                .deliveryAddress("99 Hai Bà Trưng, Quận 3, TP.HCM")
                .deliveryLatitude(10.78).deliveryLongitude(106.69)
                .build();
        DemoPiiMasker.maskOrder(order, "real_customer");
        assertEquals("L*** H***", order.getCustomerName());
        assertEquals("093****233", order.getCustomerPhone());
        assertEquals("***, Quận 3, TP.HCM", order.getDeliveryAddress());
        assertNull(order.getDeliveryLatitude());

        OrderDetailRes detail = OrderDetailRes.builder()
                .orderId(5L)
                .customer(OrderCustomerRes.builder().customerId(10L).fullName("Lê Hoàng").phoneNumber("0938112233").build())
                .deliveryAddress("99 Hai Bà Trưng, Quận 3, TP.HCM")
                .note("[Người nhận: Lê Hoàng - 0938112233] Ghi chú")
                .deliveryLatitude(10.78).deliveryLongitude(106.69)
                .build();
        DemoPiiMasker.maskOrderDetail(detail, "real_customer");
        assertEquals("L*** H***", detail.getCustomer().getFullName());
        assertEquals("093****233", detail.getCustomer().getPhoneNumber());
        assertEquals("***, Quận 3, TP.HCM", detail.getDeliveryAddress());
        assertNull(detail.getNote());
        assertNull(detail.getDeliveryLongitude());

        Map<String, Object> ret = new LinkedHashMap<>();
        ret.put("customerName", "Phạm Minh");
        ret.put("customerPhone", "0977889900");
        DemoPiiMasker.maskReturnMap(ret, "real_customer");
        assertEquals("P*** M***", ret.get("customerName"));
        assertEquals("097****900", ret.get("customerPhone"));

        TrashItemRes trash = TrashItemRes.builder()
                .id(3L).name("Phạm Minh").phone("0977889900").email("minh@example.com").build();
        DemoPiiMasker.maskTrashItem(trash, "real_customer");
        assertEquals("P*** M***", trash.getName());
        assertEquals("097****900", trash.getPhone());
        assertEquals("m***@example.com", trash.getEmail());
    }

    @Test
    void doesNotMaskForNormalStaffOrOwnDemoCustomerData() {
        loginNormalStaff();
        CustomerRes normalView = CustomerRes.builder()
                .firstName("Văn An").lastName("Nguyễn").phoneNumber("0901234567")
                .accumulatePoint(321)
                .address("123 Lê Lợi, Quận 1, TP.HCM").build();
        DemoPiiMasker.maskCustomer(normalView, "real_customer");
        assertEquals("Văn An", normalView.getFirstName());
        assertEquals("0901234567", normalView.getPhoneNumber());
        assertEquals(321, normalView.getAccumulatePoint());
        assertEquals("123 Lê Lợi, Quận 1, TP.HCM", normalView.getAddress());

        loginDemoCustomer();
        CustomerRes selfView = CustomerRes.builder()
                .firstName("Demo").lastName("Khách").phoneNumber("0900000001")
                .accumulatePoint(321)
                .address("1 Đường Demo, Quận 1, TP.HCM").build();
        DemoPiiMasker.maskCustomer(selfView, "demo_customer");
        assertEquals("Demo", selfView.getFirstName());
        assertEquals("0900000001", selfView.getPhoneNumber());
        assertEquals(321, selfView.getAccumulatePoint());
        assertEquals("1 Đường Demo, Quận 1, TP.HCM", selfView.getAddress());
    }

    @Test
    void masksEmployeeAvatarExportLineReasonsAndHiddenReviewsForDemoAccounts() {
        loginDemoManager();

        EmployeeRes selfEmployee = EmployeeRes.builder()
                .id(9L).firstName("Quản lý").lastName("Demo")
                .avatar("https://cdn.example.com/demo-avatar.png")
                .build();
        DemoPiiMasker.maskEmployee(selfEmployee, "demo_manager");
        assertNull(selfEmployee.getAvatar());

        ExportReceiptDetailRes exportReceipt = ExportReceiptDetailRes.builder()
                .receiptId(11L).note("Ghi chú nội bộ")
                .items(List.of(
                        ExportReceiptItemRes.builder().id(1L).skuId(101L).reason("Rách vai").build(),
                        ExportReceiptItemRes.builder().id(2L).skuId(102L).reason("Khách trả hỏng").build()))
                .build();
        DemoPiiMasker.maskExportReceipt(exportReceipt);
        assertNull(exportReceipt.getNote());
        assertNull(exportReceipt.getItems().get(0).getReason());
        assertNull(exportReceipt.getItems().get(1).getReason());

        ReviewRes.ReviewResBuilder hiddenReview = ReviewRes.builder()
                .id(20L).title("Tiêu đề ẩn").body("Nội dung có thể chứa SĐT 0901234567")
                .hidden(true).hiddenReason("Lý do nội bộ");
        DemoPiiMasker.maskAdminReview(hiddenReview, true);
        ReviewRes maskedHidden = hiddenReview.build();
        assertNull(maskedHidden.getTitle());
        assertNull(maskedHidden.getBody());
        assertNull(maskedHidden.getHiddenReason());

        ReviewRes.ReviewResBuilder visibleReview = ReviewRes.builder()
                .id(21L).title("Đẹp").body("Vải mát")
                .hidden(false).hiddenReason("Lý do cũ");
        DemoPiiMasker.maskAdminReview(visibleReview, false);
        ReviewRes maskedVisible = visibleReview.build();
        assertEquals("Đẹp", maskedVisible.getTitle());
        assertEquals("Vải mát", maskedVisible.getBody());
        assertNull(maskedVisible.getHiddenReason());

        loginNormalStaff();
        EmployeeRes staffEmployee = EmployeeRes.builder().avatar("https://cdn.example.com/real.png").build();
        DemoPiiMasker.maskEmployee(staffEmployee, "other_staff");
        assertEquals("https://cdn.example.com/real.png", staffEmployee.getAvatar());

        ExportReceiptDetailRes staffExport = ExportReceiptDetailRes.builder()
                .note("Xuất hủy").items(List.of(ExportReceiptItemRes.builder().reason("Lỗi may").build())).build();
        DemoPiiMasker.maskExportReceipt(staffExport);
        assertEquals("Xuất hủy", staffExport.getNote());
        assertEquals("Lỗi may", staffExport.getItems().get(0).getReason());

        ReviewRes.ReviewResBuilder staffReview = ReviewRes.builder()
                .title("Spam").body("Nội dung").hidden(true).hiddenReason("Quảng cáo");
        DemoPiiMasker.maskAdminReview(staffReview, true);
        ReviewRes builtStaffReview = staffReview.build();
        assertEquals("Spam", builtStaffReview.getTitle());
        assertEquals("Nội dung", builtStaffReview.getBody());
        assertEquals("Quảng cáo", builtStaffReview.getHiddenReason());
    }
}
