package com.springboot.fasearch.modules.publish;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;

import com.springboot.fasearch.modules.publish.service.interfaces.PublishService;

/** The product-scoped lookup finds its open draft however many unrelated drafts are queued. */
@SpringBootTest
class DraftLookupIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired PublishService publish;

    @Test
    void productDraftIsFoundBehindMoreThanFiftyUnrelatedAndHistoricalDrafts() {
        String key = UUID.randomUUID().toString().substring(0, 8);
        long product = db.queryForObject("insert into san_pham(ten_sp,gia_ban,trang_thai) values (?,1,'ACTIVE') returning ma_sp", Long.class, "Lookup " + key);
        long closed = db.queryForObject("insert into product_draft(ma_sp,ten_sp,trang_thai_ban_nhap) values (?,'old','PUBLISHED') returning ma_ban_nhap", Long.class, product);
        for (int i = 0; i < 55; i++) db.update("insert into product_draft(ten_sp) values (?)", "Unrelated " + key + " " + i);
        long open = db.queryForObject("insert into product_draft(ma_sp,ten_sp) values (?,'open') returning ma_ban_nhap", Long.class, product);
        long other = db.queryForObject("insert into san_pham(ten_sp,gia_ban,trang_thai) values (?,1,'ACTIVE') returning ma_sp", Long.class, "Other " + key);
        db.update("insert into product_draft(ma_sp,ten_sp) values (?,'other open')", other);

        var found = publish.listDrafts(PageRequest.of(0, 1), product);

        assertThat(found.getContent()).extracting(d -> d.getDraftId()).containsExactly(open).doesNotContain(closed);
        assertThat(found.getContent().get(0).getProductId()).isEqualTo(product);
        assertThat(publish.listDrafts(PageRequest.of(0, 20), null).getTotalElements()).isGreaterThan(55);
    }
}
