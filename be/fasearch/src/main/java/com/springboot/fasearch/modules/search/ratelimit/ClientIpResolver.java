package com.springboot.fasearch.modules.search.ratelimit;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Xác định IP client để giới hạn tần suất.
 *
 * <p>Header proxy (CF-Connecting-IP, X-Forwarded-For) CHỈ được tin khi kết nối TCP đến từ loopback
 * (cloudflared/BFF chạy cùng máy). Request đến thẳng từ máy khác luôn dùng địa chỉ socket, nên giả
 * header không đổi được bucket. X-Forwarded-For dùng phần tử CUỐI (do proxy tin cậy gần nhất thêm vào),
 * vì phần tử đầu do client tự điền và giả được.
 */
public final class ClientIpResolver {

    private static final Pattern IP_LITERAL = Pattern.compile("^[0-9a-fA-F:.]{2,45}$");

    private ClientIpResolver() {
    }

    public static String resolve(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        if (remote == null || remote.isBlank()) {
            return "unknown";
        }
        if (isLoopback(remote)) {
            String cf = literal(request.getHeader("CF-Connecting-IP"));
            if (cf != null) {
                return bucketKey(cf);
            }
            String xff = request.getHeader("X-Forwarded-For");
            if (xff != null && !xff.isBlank()) {
                String[] hops = xff.split(",");
                String last = literal(hops[hops.length - 1]);
                if (last != null) {
                    return bucketKey(last);
                }
            }
        }
        return bucketKey(remote);
    }

    private static String literal(String raw) {
        if (raw == null) {
            return null;
        }
        String value = raw.trim();
        return IP_LITERAL.matcher(value).matches() ? value : null;
    }

    private static boolean isLoopback(String address) {
        try {
            return InetAddress.getByName(address).isLoopbackAddress();
        } catch (UnknownHostException | RuntimeException e) {
            return false;
        }
    }

    /** IPv6 gom theo /64 để không đổi địa chỉ trong cùng prefix mà né giới hạn. */
    private static String bucketKey(String ip) {
        if (!ip.contains(":")) {
            return ip;
        }
        try {
            byte[] bytes = InetAddress.getByName(ip).getAddress();
            if (bytes.length != 16) {
                return ip;
            }
            StringBuilder sb = new StringBuilder("v6:");
            for (int i = 0; i < 8; i++) {
                sb.append(String.format("%02x", bytes[i]));
            }
            return sb.toString();
        } catch (UnknownHostException | RuntimeException e) {
            return ip;
        }
    }
}
