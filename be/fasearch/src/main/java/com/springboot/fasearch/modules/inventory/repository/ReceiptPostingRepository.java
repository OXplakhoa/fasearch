package com.springboot.fasearch.modules.inventory.repository;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

import lombok.RequiredArgsConstructor;

@Repository
@RequiredArgsConstructor
public class ReceiptPostingRepository {

    private final JdbcTemplate jdbc;

    public String nextNumber(String kind) {
        String prefix = kind + "-" + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE);
        long number = jdbc.queryForObject("""
                INSERT INTO inventory_document_number (prefix, last_number) VALUES (?, 1)
                ON CONFLICT (prefix) DO UPDATE
                SET last_number = inventory_document_number.last_number + 1
                RETURNING last_number
                """, Long.class, prefix);
        return String.format(Locale.ROOT, "%s-%03d", prefix, number);
    }

    /** Claims a key in the posting transaction or returns the already committed receipt ID. */
    public Long claimOrReplay(String kind, UUID key, String hash) {
        int inserted = jdbc.update("""
                INSERT INTO inventory_receipt_request (receipt_kind, request_key, request_hash)
                VALUES (?, ?, ?) ON CONFLICT (receipt_kind, request_key) DO NOTHING
                """, kind, key, hash);
        if (inserted == 1) {
            return null;
        }

        return jdbc.queryForObject("""
                SELECT request_hash, receipt_id FROM inventory_receipt_request
                WHERE receipt_kind = ? AND request_key = ?
                """, (row, index) -> {
                    Long receiptId = row.getObject("receipt_id", Long.class);
                    if (receiptId == null || !hash.equals(row.getString("request_hash"))) {
                        throw new AppException(ErrorCode.DATA_CONFLICT);
                    }
                    return receiptId;
                }, kind, key);
    }

    public void recordReceipt(String kind, UUID key, long receiptId) {
        jdbc.update("""
                UPDATE inventory_receipt_request SET receipt_id = ?
                WHERE receipt_kind = ? AND request_key = ?
                """, receiptId, kind, key);
    }
}
