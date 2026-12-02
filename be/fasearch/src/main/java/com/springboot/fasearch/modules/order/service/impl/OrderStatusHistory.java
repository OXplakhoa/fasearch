package com.springboot.fasearch.modules.order.service.impl;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.modules.order.dto.response.OrderStatusEventRes;

import lombok.RequiredArgsConstructor;

/** Durable per-order status timeline; each event is written in the same transaction as the status change. */
@Component
@RequiredArgsConstructor
public class OrderStatusHistory {

    private static final int NOTE_MAX = 1000;
    private final JdbcTemplate db;

    public void record(Long orderId, OrderStatus status, String actor, String note) {
        String clean = note == null || note.isBlank() ? null : note.trim();
        if (clean != null && clean.length() > NOTE_MAX) clean = clean.substring(0, NOTE_MAX);
        db.update("insert into don_hang_su_kien(ma_don_hang, trang_thai, nguoi_thuc_hien, ghi_chu) values (?,?,?,?)",
                orderId, status.name(), actor, clean);
    }

    public List<OrderStatusEventRes> list(Long orderId) {
        return db.query("select ma_su_kien, trang_thai, thoi_gian, nguoi_thuc_hien, ghi_chu from don_hang_su_kien"
                + " where ma_don_hang=? order by thoi_gian, ma_su_kien", (rs, row) -> new OrderStatusEventRes(
                rs.getLong(1), OrderStatus.valueOf(rs.getString(2)), rs.getObject(3, LocalDateTime.class),
                rs.getString(4), rs.getString(5)), orderId);
    }
}
