package com.springboot.fasearch.modules.user;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.service.interfaces.AuthService;
import com.springboot.fasearch.modules.csv.service.interfaces.CsvExportService;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.user.service.interfaces.UserService;
import com.springboot.fasearch.security.TestAuthorities;

/** Runs with explicit DB_* variables set to a throwaway test database. */
@SpringBootTest
class PeopleAuditIntegrationTest {
    @Autowired JdbcTemplate db;
    @Autowired UserService users;
    @Autowired AuthService auth;
    @Autowired OrderService orders;
    @Autowired CsvExportService csv;
    @Autowired LoyaltyService loyalty;
    @MockitoBean StripeCheckoutService stripe;

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private void as(String name, String role) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(name, null, TestAuthorities.forRole(role)));
    }

    private long id(String sql, Object... args) { return db.queryForObject(sql, Long.class, args); }

    private long account(String user, String role, String status) {
        return id("insert into tai_khoan(ten_dang_nhap,mat_khau,trang_thai,ma_vai_tro) values (?,'x',?,(select ma_vai_tro from vai_tro where ten_vai_tro=?)) returning ma_tk",
                user, status, role);
    }

    private long customer(String name, long account) {
        return id("insert into khach_hang(ten_kh,ho_kh,diem_tich_luy,ma_tk) values (?,'Test',0,?) returning ma_kh", name, account);
    }

    @Test
    void customerListAndExportShareTheAccountStatusFilter() {
        String key = "Cu" + UUID.randomUUID().toString().substring(0, 8);
        customer(key + "A", account("p_" + key + "a", "CUSTOMER", "LOCKED"));
        customer(key + "B", account("p_" + key + "b", "CUSTOMER", "ACTIVE"));
        as("p_admin", "OWNER");
        var locked = users.getCustomers(PageRequest.of(0, 10), key, null, null, AccountStatus.LOCKED);
        var active = users.getCustomers(PageRequest.of(0, 10), key, null, null, AccountStatus.ACTIVE);
        var all = users.getCustomers(PageRequest.of(0, 10), key, null, null, null);
        assertThat(locked.getContent()).extracting("lastName").containsExactly(key + "A");
        assertThat(active.getContent()).extracting("lastName").containsExactly(key + "B");
        assertThat(all.getContent()).hasSize(2);
        assertThat(csv.prepareCustomers(key, null, null, AccountStatus.LOCKED).rows()).isEqualTo(1);
        assertThat(csv.prepareCustomers(key, null, null, null).rows()).isEqualTo(2);
    }

    @Test
    void orderListFiltersByCustomerForStaffAndStaysScopedForCustomers() {
        String key = UUID.randomUUID().toString().substring(0, 8);
        long accA = account("o_" + key + "a", "CUSTOMER", "ACTIVE");
        long accB = account("o_" + key + "b", "CUSTOMER", "ACTIVE");
        long a = customer("OrdA" + key, accA);
        long b = customer("OrdB" + key, accB);
        for (long c : new long[] {a, b}) {
            db.update("insert into don_hang(ma_kh,ma_don,trang_thai,phi_van_chuyen,tong_tien) values (?,?,'PENDING',0,100000)",
                    c, "SC" + key + (c == a ? "A" : "B"));
        }
        as("p_admin", "OWNER");
        var forA = orders.getOrders(PageRequest.of(0, 10), null, null, null, null, null, null, a);
        assertThat(forA.getContent()).extracting("orderCode").containsExactly("SC" + key + "A");

        as("o_" + key + "b", "CUSTOMER");
        var own = orders.getOrders(PageRequest.of(0, 10), null, null, null, null, null, null, a);
        assertThat(own.getContent()).extracting("orderCode").containsExactly("SC" + key + "B");
    }

    @Test
    void internalAccountsComeFromOneQueryAndUnlinkedExcludesProfilesInUse() {
        String key = UUID.randomUUID().toString().substring(0, 8);
        long staff = account("i_" + key + "s", "STAFF", "ACTIVE");
        long admin = account("i_" + key + "a", "SYSTEM_ADMIN", "ACTIVE");
        long cust = account("i_" + key + "c", "CUSTOMER", "ACTIVE");
        db.update("insert into nhan_vien(ten_nv,sdt,cccd,ma_tk) values ('Linked',?,?,?)",
                "09" + Math.abs(key.hashCode() % 100000000), "9" + Math.abs(key.hashCode() % 100000000), admin);
        as("p_admin", "OWNER");
        var internal = auth.getAccounts(PageRequest.of(0, 50), "i_" + key, null, null, true, false);
        assertThat(internal.getContent()).extracting("id").containsExactlyInAnyOrder(staff, admin);
        assertThat(internal.getContent()).extracting("id").doesNotContain(cust);
        var free = auth.getAccounts(PageRequest.of(0, 50), "i_" + key, null, null, true, true);
        assertThat(free.getContent()).extracting("id").containsExactly(staff);
        var staffOnly = auth.getAccounts(PageRequest.of(0, 50), "i_" + key, RoleType.STAFF, null, false, false);
        assertThat(staffOnly.getContent()).extracting("id").containsExactly(staff);
    }

    private int logged(String type, String id) {
        return db.queryForObject("select count(*) from activity_log where object_type=? and object_id=?", Integer.class, type, id);
    }

    @Test
    void auditCoversCategoryEnglishNameSaleDraftAndAiSync() {
        String key = UUID.randomUUID().toString().substring(0, 8);
        long category = id("insert into danh_muc(ten_danh_muc) values (?) returning ma_danh_muc", "Audit " + key);
        int before = logged("CATEGORY", String.valueOf(category));
        db.update("update danh_muc set ten_danh_muc_en='Audit EN' where ma_danh_muc=?", category);
        assertThat(logged("CATEGORY", String.valueOf(category))).isEqualTo(before + 1);
        assertThat(db.queryForObject("select jsonb_exists(changes,'ten_danh_muc_en') from activity_log where object_type='CATEGORY' and object_id=? order by id desc limit 1",
                Boolean.class, String.valueOf(category))).isTrue();

        long campaign = id("insert into sale_campaign(slug,name_vi,name_en,starts_at,ends_at) values (?,?,?,now(),now()+interval '1 day') returning id",
                "audit-" + key, "Audit " + key, "Audit " + key);
        assertThat(logged("SALE_CAMPAIGN", String.valueOf(campaign))).isEqualTo(1);
        db.update("update sale_campaign set active=false where id=?", campaign);
        assertThat(logged("SALE_CAMPAIGN", String.valueOf(campaign))).isEqualTo(2);
        db.update("update sale_campaign set description_vi='Mô tả riêng tư' where id=?", campaign);
        String changes = db.queryForObject("select changes::text from activity_log where object_type='SALE_CAMPAIGN' and object_id=? order by id desc limit 1",
                String.class, String.valueOf(campaign));
        assertThat(changes).contains("description_vi_changed").doesNotContain("riêng tư");

        long product = id("insert into san_pham(ten_sp,gia_ban,trang_thai) values (?,100000,'ACTIVE') returning ma_sp", "Audit " + key);
        db.update("insert into sale_campaign_item(campaign_id,product_id,percent_off,quota) values (?,?,10,5)", campaign, product);
        assertThat(logged("SALE_ITEM", String.valueOf(campaign))).isEqualTo(1);
        db.update("update sale_campaign_item set sold=1 where campaign_id=?", campaign);
        assertThat(logged("SALE_ITEM", String.valueOf(campaign))).isEqualTo(1);

        long draft = id("insert into product_draft(ten_sp,gia_ban,mo_ta) values (?,100000,'riêng') returning ma_ban_nhap", "Draft " + key);
        assertThat(logged("PRODUCT_DRAFT", String.valueOf(draft))).isEqualTo(1);
        db.update("update product_draft set trang_thai_ban_nhap='PUBLISHED' where ma_ban_nhap=?", draft);
        assertThat(logged("PRODUCT_DRAFT", String.valueOf(draft))).isEqualTo(2);

        db.update("insert into product_ai_sync(ma_sp,phien_ban,trang_thai) values (?,1,'PENDING')", product);
        db.update("update product_ai_sync set trang_thai='FAILED', so_lan_thu=1 where ma_sp=?", product);
        assertThat(logged("AI_SYNC", String.valueOf(product))).isEqualTo(2);
    }

    @Test
    void currentLoyaltyPolicyIsTheEnabledOneNotAWindowOfTheList() {
        as("p_admin", "OWNER");
        var current = loyalty.currentPolicyResponse();
        Long enabled = db.queryForList("select policy_id from loyalty_policy where status='ENABLED' order by policy_id desc limit 1", Long.class)
                .stream().findFirst().orElse(null);
        if (enabled == null) {
            assertThat(current == null || current.getPolicyId() != null).isTrue();
        } else {
            assertThat(current.getPolicyId()).isEqualTo(enabled);
            assertThat(current.getStatus()).isEqualTo("ENABLED");
        }
    }
}
