package com.springboot.fasearch.modules.sourcing.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.common.util.LogMask;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequest;
import com.springboot.fasearch.modules.sourcing.entity.SourcingSenderRole;

import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class SourcingEmailService {

    private final BrevoMailClient mailClient;
    private final JdbcTemplate db;
    private final String baseUrl;
    private final String fallbackStaffEmail;

    @Autowired
    public SourcingEmailService(
            BrevoMailClient mailClient,
            JdbcTemplate db,
            @Value("${app.frontend-base-url:http://127.0.0.1:3202}") String baseUrl,
            @Value("${sourcing.notify-email:}") String fallbackStaffEmail) {
        this.mailClient = mailClient;
        this.db = db;
        this.baseUrl = baseUrl == null ? "http://127.0.0.1:3202" : baseUrl.replaceAll("/+$", "");
        this.fallbackStaffEmail = fallbackStaffEmail == null ? "" : fallbackStaffEmail.trim();
    }

    public void notifyThreadMessage(SourcingRequest request, SourcingSenderRole senderRole, String messagePreview) {
        if (request == null || request.getId() == null) {
            return;
        }
        Map<String, String> recipients = resolveRecipients(request, senderRole);
        if (recipients.isEmpty()) {
            return;
        }
        String link = senderRole == SourcingSenderRole.CUSTOMER
                ? baseUrl + "/quan-tri/yeu-cau-tim-hang/" + request.getId()
                : baseUrl + "/tai-khoan/yeu-cau-tim-hang/" + request.getId();
        String subject = senderRole == SourcingSenderRole.CUSTOMER
                ? "[FaSearch] Tin nhắn mới từ khách hàng — Yêu cầu " + request.getRequestCode()
                : "[FaSearch] Phản hồi mới cho yêu cầu tìm hàng " + request.getRequestCode();
        String preview = messagePreview == null || messagePreview.isBlank()
                ? "(Hình ảnh đính kèm)"
                : (messagePreview.length() > 240 ? messagePreview.substring(0, 240) + "…" : messagePreview);

        for (Map.Entry<String, String> recipient : recipients.entrySet()) {
            String email = recipient.getKey();
            String name = recipient.getValue();
            if (!tryAcquireThrottleSlot(request.getId(), email)) {
                log.debug("Throttled sourcing email for request={} recipient={}", request.getRequestCode(), LogMask.email(email));
                continue;
            }
            String text = "Chào " + name + ",\n\n"
                    + "Yêu cầu tìm hàng " + request.getRequestCode() + " có tin nhắn mới:\n"
                    + preview + "\n\n"
                    + "Xem chi tiết tại: " + link + "\n";
            String html = "<p>Chào " + escape(name) + ",</p>"
                    + "<p>Yêu cầu tìm hàng <strong>" + escape(request.getRequestCode()) + "</strong> có tin nhắn mới:</p>"
                    + "<blockquote style=\"border-left:3px solid #3730d8;padding:8px 12px;margin:12px 0;background:#f1f0ea;\">"
                    + escape(preview) + "</blockquote>"
                    + "<p><a href=\"" + escape(link) + "\">Xem chi tiết yêu cầu tìm hàng</a></p>";
            dispatchAfterCommit(() -> {
                try {
                    mailClient.send(email, name, subject, html, text);
                } catch (RuntimeException ex) {
                    log.warn("Failed to send sourcing thread email for request={} recipient={}: {}",
                            request.getRequestCode(), LogMask.email(email), ex.getMessage());
                }
            });
        }
    }

    /**
     * Atomic 10-minute per-thread per-recipient throttle.
     * Protected so unit tests can also override or verify it directly.
     */
    protected boolean tryAcquireThrottleSlot(Long requestId, String recipientEmail) {
        List<Long> claimed = db.queryForList("""
                INSERT INTO sourcing_email_throttle (request_id, recipient_email, last_sent_at)
                VALUES (?, ?, NOW())
                ON CONFLICT (request_id, recipient_email) DO UPDATE
                SET last_sent_at = EXCLUDED.last_sent_at
                WHERE sourcing_email_throttle.last_sent_at <= NOW() - INTERVAL '10 minutes'
                RETURNING request_id
                """, Long.class, requestId, recipientEmail.toLowerCase(Locale.ROOT));
        return !claimed.isEmpty();
    }

    private Map<String, String> resolveRecipients(SourcingRequest request, SourcingSenderRole senderRole) {
        Map<String, String> result = new LinkedHashMap<>();
        if (senderRole == SourcingSenderRole.STAFF) {
            String email = request.getContactEmail();
            if ((email == null || email.isBlank())
                    && request.getCustomer() != null
                    && request.getCustomer().getAccount() != null) {
                email = request.getCustomer().getAccount().getEmail();
            }
            if (email != null && !email.isBlank()) {
                String name = request.getCustomer() != null
                        ? ((request.getCustomer().getFirstName() != null ? request.getCustomer().getFirstName() : "")
                        + " " + (request.getCustomer().getLastName() != null ? request.getCustomer().getLastName() : "")).trim()
                        : "bạn";
                result.put(email.trim().toLowerCase(Locale.ROOT), name.isEmpty() ? "bạn" : name);
            }
            return result;
        }

        // Customer message -> notify active staff with SOURCING_HANDLE or OWNER (excluding demo accounts)
        List<Map<String, Object>> staffRows = db.queryForList("""
                SELECT DISTINCT t.email, t.ten_dang_nhap
                FROM tai_khoan t
                JOIN vai_tro v ON v.ma_vai_tro = t.ma_vai_tro
                LEFT JOIN user_roles ur ON ur.account_id = t.ma_tk
                LEFT JOIN role_permissions rp ON rp.role_id = ur.role_id
                WHERE COALESCE(t.da_xoa, FALSE) = FALSE
                  AND t.trang_thai = 'ACTIVE'
                  AND COALESCE(t.is_demo, FALSE) = FALSE
                  AND t.email IS NOT NULL AND BTRIM(t.email) <> ''
                  AND (v.ten_vai_tro = 'OWNER'
                       OR (v.ten_vai_tro = 'STAFF' AND rp.permission_code = 'SOURCING_HANDLE'))
                ORDER BY t.email
                """);
        for (Map<String, Object> row : staffRows) {
            String email = String.valueOf(row.get("email")).trim().toLowerCase(Locale.ROOT);
            String name = row.get("ten_dang_nhap") == null ? "Nhân viên" : String.valueOf(row.get("ten_dang_nhap"));
            result.putIfAbsent(email, name);
        }
        if (result.isEmpty() && !fallbackStaffEmail.isBlank()) {
            result.put(fallbackStaffEmail.toLowerCase(Locale.ROOT), "FaSearch Team");
        }
        return result;
    }

    private static void dispatchAfterCommit(Runnable task) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private static String escape(String value) {
        if (value == null) return "";
        return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
