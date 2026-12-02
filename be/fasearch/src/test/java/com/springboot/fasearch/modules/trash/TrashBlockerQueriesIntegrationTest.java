package com.springboot.fasearch.modules.trash;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import com.springboot.fasearch.modules.trash.repository.TrashRepository;

/** The finder queries resolve the same rows as the count checks they accompany. */
@SpringBootTest
class TrashBlockerQueriesIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired TrashRepository trash;

    @Test
    void categoryVariantAndAccountFindersReturnTheBlockingRecord() {
        String key = UUID.randomUUID().toString().substring(0, 10);
        long live = id("insert into danh_muc(ten_danh_muc) values (?) returning ma_danh_muc", "Blocker " + key);
        long gone = id("insert into danh_muc(ten_danh_muc,da_xoa) values (?,true) returning ma_danh_muc", "blocker  " + key.toUpperCase());
        assertThat(trash.countCategoryNameConflicts(gone)).isEqualTo(1);
        assertThat(trash.findCategoryNameConflictId(gone)).contains(live);

        long product = id("insert into san_pham(ten_sp,gia_ban,trang_thai) values ('Blocker',1,'ACTIVE') returning ma_sp");
        long first = id("insert into bien_the_sp(ma_sp,mau_sac,kich_co,ma_vach) values (?,'Đen','M',?) returning ma_sku", product, "B" + key);
        long removed = id("insert into bien_the_sp(ma_sp,mau_sac,kich_co,ma_vach,da_xoa) values (?,'Đen','M',?,true) returning ma_sku", product, "C" + key);
        assertThat(trash.countVariantSiblingConflicts(removed)).isEqualTo(1);
        assertThat(trash.findVariantSiblingConflictId(removed)).contains(first);
        assertThat(trash.findProductIdOfVariant(removed)).contains(product);
        assertThat(trash.findVariantBarcodeConflictId(removed)).isEmpty();

        long account = id("""
                insert into tai_khoan(ten_dang_nhap,mat_khau,trang_thai,ma_vai_tro,da_xoa)
                values (?,'x','INACTIVE',(select ma_vai_tro from vai_tro where ten_vai_tro='CUSTOMER'),true) returning ma_tk
                """, "blk_" + key);
        long customer = id("insert into khach_hang(ten_kh,diem_tich_luy,ma_tk) values ('Blocker',0,?) returning ma_kh", account);
        assertThat(trash.findAccountIdOfCustomer(customer)).contains(account);
        assertThat(trash.findLiveCustomerIdForAccount(account)).contains(customer);
        assertThat(trash.findLiveEmployeeIdForAccount(account)).isEmpty();
        assertThat(trash.findAccountUsernameConflictId(account)).isEmpty();
    }

    private long id(String sql, Object... params) {
        return db.queryForObject(sql, Long.class, params);
    }
}
