package com.springboot.fasearch.modules.order;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.modules.order.dto.request.OrderCancelReq;
import com.springboot.fasearch.modules.order.dto.request.OrderStatusUpdateReq;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.security.TestAuthorities;

@SpringBootTest
class OrderStatusEventsIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired OrderService orders;
    private String owner;

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void statusChangesKeepActorTimeAndTheOriginalNoteWithDelimiterCharacters() {
        long order = order("PENDING");
        authenticate("status-admin", "ADMIN");
        String note = "Gọi khách | xác nhận ] lại: [PACKING]";
        var request = new OrderStatusUpdateReq();
        request.setStatus(OrderStatus.CONFIRMED);
        request.setNote("  " + note + "  ");
        orders.updateOrderStatus(order, request);
        request.setStatus(OrderStatus.PACKING);
        request.setNote(null);
        var detail = orders.updateOrderStatus(order, request);

        assertThat(detail.getStatusHistory()).hasSize(2);
        var first = detail.getStatusHistory().get(0);
        assertThat(first.status()).isEqualTo(OrderStatus.CONFIRMED);
        assertThat(first.actor()).isEqualTo("status-admin");
        assertThat(first.note()).isEqualTo(note);
        assertThat(first.at()).isNotNull();
        assertThat(detail.getStatusHistory().get(1).note()).isNull();
        assertThat(detail.getNote()).isNull();
    }

    @Test
    void cancellationStoresTheReasonAsAnEventAndAppendsNothingToTheNote() {
        long order = order("PENDING");
        db.update("update don_hang set ghi_chu='Giao giờ hành chính' where ma_don_hang=?", order);
        authenticate("status-admin", "ADMIN");
        var detail = orders.cancelOrder(order, OrderCancelReq.builder().reason("Khách đổi ý | hết hàng").build());

        var event = detail.getStatusHistory().get(detail.getStatusHistory().size() - 1);
        assertThat(event.status()).isEqualTo(OrderStatus.CANCELLED);
        assertThat(event.actor()).isEqualTo("status-admin");
        assertThat(event.note()).isEqualTo("Khách đổi ý | hết hàng");
        assertThat(detail.getNote()).isEqualTo("Giao giờ hành chính");
    }

    @Test
    void customersAndRoleWithoutOrderViewDoNotReceiveTheTimeline() {
        long order = order("PENDING");
        db.update("insert into don_hang_su_kien(ma_don_hang,trang_thai,nguoi_thuc_hien) values (?,'PENDING','someone')", order);
        authenticate("status-admin", "ADMIN");
        assertThat(orders.getOrderById(order).getStatusHistory()).hasSize(1);
        db.update("insert into don_hang_su_kien(ma_don_hang,trang_thai,nguoi_thuc_hien,ghi_chu) values (?,'CONFIRMED','someone','Đã gọi | khách ] ok')", order);
        db.update("insert into don_hang_su_kien(ma_don_hang,trang_thai,nguoi_thuc_hien,ghi_chu) values (?,'CANCELLED','someone','Hết hàng')", order);
        db.update("update don_hang set ghi_chu='Giao giờ hành chính' where ma_don_hang=?", order);
        authenticate(owner, "CUSTOMER");
        var customerView = orders.getOrderById(order);
        assertThat(customerView.getStatusHistory()).isNullOrEmpty();
        assertThat(customerView.getNote()).isEqualTo("Giao giờ hành chính | [CONFIRMED]: Đã gọi   khách   ok | [HỦY ĐƠN - KHÁCH HÀNG]: Hết hàng");
    }

    private long order(String status) {
        String key = UUID.randomUUID().toString().substring(0, 12);
        long account = db.queryForObject("""
                insert into tai_khoan(ten_dang_nhap,mat_khau,trang_thai,ma_vai_tro)
                values (?,'test','ACTIVE',(select ma_vai_tro from vai_tro where ten_vai_tro='CUSTOMER')) returning ma_tk
                """, Long.class, "events_" + key);
        owner = "events_" + key;
        long customer = db.queryForObject("insert into khach_hang(ten_kh,diem_tich_luy,ma_tk) values ('Fixture',0,?) returning ma_kh", Long.class, account);
        long product = db.queryForObject("insert into san_pham(ten_sp,gia_ban,trang_thai) values ('Event fixture',50000,'ACTIVE') returning ma_sp", Long.class);
        long sku = db.queryForObject("insert into bien_the_sp(ma_sp,mau_sac,kich_co,ma_vach) values (?,'Đen','M',?) returning ma_sku", Long.class, product, key);
        db.update("insert into ton_kho(ma_sku,so_luong_vat_ly,so_luong_tam_giu,so_luong_kha_dung) values (?,10,2,8)", sku);
        long order = db.queryForObject("""
                insert into don_hang(ma_kh,ma_don,trang_thai,checkout_payment_mode,phi_van_chuyen,tong_tien)
                values (?,?,?,'COD',0,100000) returning ma_don_hang
                """, Long.class, customer, "DH-EVT-" + key, status);
        db.update("insert into ct_don_hang(ma_don_hang,ma_sku,so_luong,don_gia) values (?,?,2,50000)", order, sku);
        return order;
    }

    private static void authenticate(String username, String role) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(username, null, TestAuthorities.forRole(role)));
    }
}
