package com.springboot.fasearch.security;

import java.io.IOException;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import com.springboot.fasearch.modules.system.service.RestoreMaintenance;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

public class RestoreMaintenanceFilter extends OncePerRequestFilter {
    public static final String PROGRESS_PATH = "/api/v1/admin/system/backups/restore-progress";
    private static final String VNPAY_IPN = "/api/v1/payments/vnpay/ipn";
    private final RestoreMaintenance maintenance;

    public RestoreMaintenanceFilter(RestoreMaintenance maintenance) {
        this.maintenance = maintenance;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (isProgressRequest(request)) {
            chain.doFilter(request, response);
            return;
        }
        try (var lease = maintenance.enter()) {
            if (lease != null) {
                chain.doFilter(request, response);
                return;
            }
            response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            if ("GET".equals(request.getMethod()) && path(request).equals(VNPAY_IPN)) {
                response.getWriter().write("{\"RspCode\":\"99\",\"Message\":\"Maintenance\"}");
                return;
            }
            response.setStatus(503);
            response.setHeader(HttpHeaders.RETRY_AFTER, "10");
            response.getWriter().write("""
                    {"success":false,"code":503,"errorCode":"RESTORE_MAINTENANCE"}
                    """);
        }
    }

    static boolean isProgressRequest(HttpServletRequest request) {
        return "GET".equals(request.getMethod()) && path(request).equals(PROGRESS_PATH);
    }

    private static String path(HttpServletRequest request) {
        return request.getRequestURI().substring(request.getContextPath().length());
    }
}
