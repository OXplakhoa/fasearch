package com.springboot.fasearch.security;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.shared.ApiResponse;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Chặn các thao tác ghi và xuất dữ liệu nhạy cảm đối với tài khoản demo công khai
 * (có authority {@link SecurityUtils#DEMO_AUTHORITY}).
 *
 * <p>Chỉ cho phép đăng nhập và một danh sách hẹp các request tính toán không thay đổi DB.
 */
@Component
public class DemoReadOnlyFilter extends OncePerRequestFilter {

    private static final Set<String> READ_METHODS = Set.of("GET", "HEAD", "OPTIONS");

    private static final Set<String> ALLOWED_WRITE_POST_PATHS = Set.of(
            "/api/v1/auth/login",
            "/api/v1/search/text",
            "/api/v1/search/image",
            "/api/v1/search/multimodal",
            "/api/v1/cart/quote",
            "/api/v1/orders/calculate-shipping-fee",
            "/api/v1/payments/calculate"
    );

    private static final Pattern SIZE_ADVICE_PATH = Pattern.compile("^/api/v1/products/\\d+/size-advice$");
    private static final Pattern POS_QUOTE_PATH = Pattern.compile("^/api/v1/orders/pos/\\d+/quote$");
    /** Ảnh đổi trả do khách thật tải lên (có thể chứa nhãn giao hàng, khuôn mặt): không cho demo xem. */
    private static final Pattern RETURN_PHOTO_PATH = Pattern.compile("^/api/v1/(admin/)?returns/[^/]+/photos(/.*)?$");
    private static final String SYSTEM_PATH = "/api/v1/admin/system";
    private static final Set<String> DEMO_SYSTEM_READS = Set.of(SYSTEM_PATH + "/health", SYSTEM_PATH + "/backups");

    private final ObjectMapper objectMapper;

    public DemoReadOnlyFilter() {
        this.objectMapper = new ObjectMapper();
        this.objectMapper.registerModule(new JavaTimeModule());
        this.objectMapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        if (!SecurityUtils.isDemoAccount()) {
            filterChain.doFilter(request, response);
            return;
        }

        String method = request.getMethod() == null ? "" : request.getMethod().toUpperCase(Locale.ROOT);
        String path = normalizePath(request);
        if (!isAllowed(method, path)) {
            writeDemoReadOnly(response);
            return;
        }

        filterChain.doFilter(request, response);
    }

    static boolean isAllowed(String method, String path) {
        if (method == null || path == null) {
            return false;
        }
        String normalizedMethod = method.toUpperCase(Locale.ROOT);
        if (READ_METHODS.contains(normalizedMethod)) {
            // Fail closed on encoded / case variants: check the decoded, lower-cased path too.
            return !isBlockedGetPath(path) && !isBlockedGetPath(decodedLower(path));
        }
        if (!"POST".equals(normalizedMethod)) {
            return false;
        }
        // The write allowlist is exact: anything encoded, non-canonical or odd never matches.
        if (path.indexOf('%') >= 0 || path.indexOf('\\') >= 0 || path.contains("//") || path.contains("/.")) {
            return false;
        }
        return ALLOWED_WRITE_POST_PATHS.contains(path) || POS_QUOTE_PATH.matcher(path).matches()
                || SIZE_ADVICE_PATH.matcher(path).matches();
    }

    private static boolean isBlockedGetPath(String path) {
        return path == null
                || "/api/v1/admin/csv".equals(path)
                || path.startsWith("/api/v1/admin/csv/")
                || "/api/v1/admin/audit".equals(path)
                || path.startsWith("/api/v1/admin/audit/")
                || RETURN_PHOTO_PATH.matcher(path).matches()
                || ((path.equals(SYSTEM_PATH) || path.startsWith(SYSTEM_PATH + "/"))
                        && !DEMO_SYSTEM_READS.contains(path));
    }

    /** Percent-decoded (repeatedly), lower-cased, with duplicate and trailing slashes collapsed; null if malformed. */
    static String decodedLower(String path) {
        String current = path;
        try {
            for (int i = 0; i < 3 && current.indexOf('%') >= 0; i++) {
                current = java.net.URLDecoder.decode(current.replace("+", "%2B"), java.nio.charset.StandardCharsets.UTF_8);
            }
        } catch (IllegalArgumentException e) {
            return null;
        }
        current = current.replace('\\', '/').replaceAll("/{2,}", "/").toLowerCase(Locale.ROOT);
        int semicolon = current.indexOf(';');
        if (semicolon >= 0) {
            current = current.substring(0, semicolon);
        }
        while (current.length() > 1 && current.endsWith("/")) {
            current = current.substring(0, current.length() - 1);
        }
        return current;
    }

    private static String normalizePath(HttpServletRequest request) {
        String uri = request.getRequestURI();
        if (uri == null || uri.isEmpty()) {
            return "/";
        }
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath)) {
            uri = uri.substring(contextPath.length());
        }
        int semicolon = uri.indexOf(';');
        if (semicolon >= 0) {
            uri = uri.substring(0, semicolon);
        }
        while (uri.length() > 1 && uri.endsWith("/")) {
            uri = uri.substring(0, uri.length() - 1);
        }
        return uri;
    }

    private void writeDemoReadOnly(HttpServletResponse response) throws IOException {
        ErrorCode errorCode = ErrorCode.DEMO_READ_ONLY;
        response.setStatus(errorCode.getHttpStatus().value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.setHeader(HttpHeaders.CACHE_CONTROL, CacheControl.noStore().getHeaderValue());

        ApiResponse<Void> apiResponse = new ApiResponse<>();
        apiResponse.setSuccess(false);
        apiResponse.setCode(errorCode.getCode());
        apiResponse.setErrorCode(errorCode.name());
        apiResponse.setMessage(errorCode.getMessage());
        apiResponse.setTimestamp(LocalDateTime.now());

        response.getWriter().write(objectMapper.writeValueAsString(apiResponse));
    }
}
