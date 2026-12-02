package com.springboot.fasearch.security;

import java.util.Map;

import com.springboot.fasearch.modules.auth.dto.response.AccountInfoRes;
import com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderCustomerRes;
import com.springboot.fasearch.modules.order.dto.response.OrderDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.review.dto.response.ReviewRes;
import com.springboot.fasearch.modules.trash.dto.response.TrashItemRes;
import com.springboot.fasearch.modules.user.dto.response.CustomerRes;
import com.springboot.fasearch.modules.user.dto.response.EmployeeRes;

/**
 * Che dữ liệu cá nhân (PII) khi người gọi là tài khoản demo công khai.
 * Không che nếu tài khoản đang xem dữ liệu của chính mình (ví dụ demo_customer xem đơn/hồ sơ của mình).
 */
public final class DemoPiiMasker {

    private DemoPiiMasker() {
    }

    public static boolean shouldMask(String ownerUsername) {
        if (!SecurityUtils.isDemoAccount()) {
            return false;
        }
        if (ownerUsername != null) {
            String current = SecurityUtils.getCurrentUsername().orElse(null);
            if (ownerUsername.equals(current)) {
                return false;
            }
        }
        return true;
    }

    public static String maskName(String value) {
        if (value == null || value.isBlank()) {
            return value;
        }
        String trimmed = value.trim();
        if ("Khách lẻ".equals(trimmed)) {
            return trimmed;
        }
        String[] parts = trimmed.split("\\s+");
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            String token = parts[i];
            if (token.isEmpty()) {
                continue;
            }
            if (out.length() > 0) {
                out.append(' ');
            }
            int firstCp = token.codePointAt(0);
            out.appendCodePoint(firstCp).append("***");
        }
        return out.toString();
    }

    public static String maskPhone(String phone) {
        if (phone == null || phone.isBlank()) {
            return phone;
        }
        String trimmed = phone.trim();
        if (trimmed.length() <= 6) {
            return "***";
        }
        return trimmed.substring(0, 3) + "****" + trimmed.substring(trimmed.length() - 3);
    }

    public static String maskEmail(String email) {
        if (email == null || email.isBlank()) {
            return email;
        }
        String trimmed = email.trim();
        int at = trimmed.lastIndexOf('@');
        if (at <= 0 || at >= trimmed.length() - 1) {
            return "***";
        }
        if (trimmed.startsWith("\"")) {
            return "***" + trimmed.substring(at);
        }
        int firstCp = trimmed.codePointAt(0);
        return new StringBuilder().appendCodePoint(firstCp).append("***").append(trimmed.substring(at)).toString();
    }

    public static String maskAddress(String address) {
        if (address == null || address.isBlank()) {
            return address;
        }
        String trimmed = address.trim();
        if ("Bán tại quầy (POS)".equals(trimmed)) {
            return trimmed;
        }
        String[] parts = trimmed.split(",");
        if (parts.length <= 1) {
            return "***";
        }
        StringBuilder out = new StringBuilder("***");
        for (int i = 1; i < parts.length; i++) {
            String segment = parts[i].trim();
            if (!segment.isEmpty()) {
                out.append(", ").append(segment);
            }
        }
        return out.toString();
    }

    public static String maskCccd(String cccd) {
        if (cccd == null || cccd.isBlank()) {
            return cccd;
        }
        return "************";
    }

    public static void maskAccount(AccountInfoRes res, String ownerUsername) {
        if (res == null || !shouldMask(ownerUsername)) {
            return;
        }
        String username = res.getUsername();
        if (username != null && !username.isBlank()) {
            res.setUsername(new StringBuilder().appendCodePoint(username.strip().codePointAt(0)).append("***").toString());
        }
        res.setEmail(maskEmail(res.getEmail()));
    }

    public static void maskCustomer(CustomerRes res, String ownerUsername) {
        if (res == null || !shouldMask(ownerUsername)) {
            return;
        }
        res.setFirstName(maskName(res.getFirstName()));
        res.setLastName(maskName(res.getLastName()));
        res.setPhoneNumber(maskPhone(res.getPhoneNumber()));
        res.setAddress(maskAddress(res.getAddress()));
        res.setAccumulatePoint(null);
        res.setDob(null);
        res.setDeliveryLatitude(null);
        res.setDeliveryLongitude(null);
    }

    public static void maskEmployee(EmployeeRes res, String ownerUsername) {
        if (res != null && SecurityUtils.isDemoAccount()) {
            res.setAvatar(null);
        }
        if (res == null || !shouldMask(ownerUsername)) {
            return;
        }
        res.setFirstName(maskName(res.getFirstName()));
        res.setLastName(maskName(res.getLastName()));
        res.setPhoneNumber(maskPhone(res.getPhoneNumber()));
        res.setCccd(maskCccd(res.getCccd()));
        res.setUsername(maskName(res.getUsername()));
        res.setAddress(maskAddress(res.getAddress()));
        res.setDob(null);
    }

    public static void maskAdminReview(ReviewRes.ReviewResBuilder review, boolean hidden) {
        if (review == null || !SecurityUtils.isDemoAccount()) {
            return;
        }
        review.hiddenReason(null);
        if (hidden) {
            review.title(null).body(null).replyBody(null).repliedAt(null);
        }
    }

    public static void maskExportReceipt(ExportReceiptDetailRes receipt) {
        if (receipt == null || !SecurityUtils.isDemoAccount()) {
            return;
        }
        receipt.setNote(null);
        if (receipt.getItems() != null) {
            receipt.getItems().forEach(item -> {
                if (item != null) {
                    item.setReason(null);
                }
            });
        }
    }

    public static void maskOrder(OrderRes res, String ownerUsername) {
        if (res == null || !shouldMask(ownerUsername)) {
            return;
        }
        res.setCustomerName(maskName(res.getCustomerName()));
        res.setCustomerPhone(maskPhone(res.getCustomerPhone()));
        res.setDeliveryAddress(maskAddress(res.getDeliveryAddress()));
        res.setDeliveryLatitude(null);
        res.setDeliveryLongitude(null);
    }

    public static void maskOrderDetail(OrderDetailRes res, String ownerUsername) {
        if (res == null || !shouldMask(ownerUsername)) {
            return;
        }
        OrderCustomerRes customer = res.getCustomer();
        if (customer != null) {
            customer.setFullName(maskName(customer.getFullName()));
            customer.setPhoneNumber(maskPhone(customer.getPhoneNumber()));
        }
        res.setDeliveryAddress(maskAddress(res.getDeliveryAddress()));
        res.setNote(null);
        res.setDeliveryLatitude(null);
        res.setDeliveryLongitude(null);
    }

    public static void maskReturnMap(Map<String, Object> map, String ownerUsername) {
        if (map == null || !shouldMask(ownerUsername)) {
            return;
        }
        if (map.get("customerName") instanceof String name) {
            map.put("customerName", maskName(name));
        }
        if (map.get("customerPhone") instanceof String phone) {
            map.put("customerPhone", maskPhone(phone));
        }
    }

    public static void maskTrashItem(TrashItemRes item, String ownerUsername) {
        if (item == null || !shouldMask(ownerUsername)) {
            return;
        }
        item.setName(maskName(item.getName()));
        item.setPhone(maskPhone(item.getPhone()));
        item.setEmail(maskEmail(item.getEmail()));
        item.setLinkedUsername(maskName(item.getLinkedUsername()));
    }
}
