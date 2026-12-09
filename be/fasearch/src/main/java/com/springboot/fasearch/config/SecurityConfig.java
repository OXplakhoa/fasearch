package com.springboot.fasearch.config;

import java.util.List;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;

import static com.springboot.fasearch.security.RestoreMaintenanceFilter.PROGRESS_PATH;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import com.springboot.fasearch.common.enums.RoleType;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import com.springboot.fasearch.security.CustomAccessDeniedHandler;
import com.springboot.fasearch.security.DemoReadOnlyFilter;
import com.springboot.fasearch.security.JwtAuthenticationEntryPoint;
import com.springboot.fasearch.security.JwtAuthenticationFilter;
import com.springboot.fasearch.security.Permission;

import lombok.RequiredArgsConstructor;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final DemoReadOnlyFilter demoReadOnlyFilter;
    private final JwtAuthenticationEntryPoint jwtAuthenticationEntryPoint;
    private final CustomAccessDeniedHandler customAccessDeniedHandler;

    private static final String[] PUBLIC_ENDPOINTS = {
            "/api/v1/auth/login",
            "/api/v1/auth/register",
            "/api/v1/auth/password/forgot",
            "/api/v1/auth/password/otp/verify",
            "/api/v1/auth/password/reset",
            "/api/v1/auth/email/verify",
            "/api/v1/orders/calculate-shipping-fee",
            "/api/v1/payments/methods",
            "/api/v1/search/**",
            "/api/v1/brands",
            "/api/v1/brands/**",
            "/api/v1/collections",
            "/api/v1/collections/**",
            "/api/v1/sale-campaigns",
            "/api/v1/sale-campaigns/**",
            "/api/v1/payments/stripe/webhook",
            "/api/v1/payments/vnpay/return",
            "/api/v1/payments/vnpay/ipn",
            "/api/v1/promotions",
            "/swagger-ui/**",
            "/swagger-ui.html",
            "/v3/api-docs/**",
            "/v3/api-docs",
            "/favicon.ico"
    };

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        String systemAdminRole = "ROLE_" + RoleType.SYSTEM_ADMIN.name();
        String customerRole = "ROLE_" + RoleType.CUSTOMER.name();

        http
                .csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(jwtAuthenticationEntryPoint)
                        .accessDeniedHandler(customAccessDeniedHandler))
                .authorizeHttpRequests(auth -> auth
                        // 1. Nhóm endpoint công khai (Public)
                        .requestMatchers(PUBLIC_ENDPOINTS).permitAll()
                        .requestMatchers("/api/v1/products/pos-lookup/**", "/api/v1/products/pos-search/**")
                                .hasAuthority(Permission.POS_USE.authority())
                        .requestMatchers("/api/v1/products/variants/*/barcode/**")
                                .hasAuthority(Permission.PRODUCT_VIEW.authority())
                        .requestMatchers(HttpMethod.GET, "/api/v1/products/variants/scan-lookup")
                                .hasAuthority(Permission.INVENTORY_VIEW.authority())
                        .requestMatchers(HttpMethod.GET, "/api/v1/products/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/products/*/size-advice").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/categories/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/reviews/products/*", "/api/v1/reviews/products/*/summary").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/back-in-stock-alerts", "/api/v1/back-in-stock-alerts/confirm", "/api/v1/back-in-stock-alerts/unsubscribe").permitAll()

                        // 2. Nhóm quản trị hệ thống: CHỈ SYSTEM_ADMIN (tài khoản, sao lưu, sức khỏe hệ thống, thùng rác tài khoản)
                        .requestMatchers(HttpMethod.GET, PROGRESS_PATH).permitAll()
                        .requestMatchers("/api/v1/admin/system", "/api/v1/admin/system/**").hasRole(RoleType.SYSTEM_ADMIN.name())
                        // Tạo / sửa tài khoản nội bộ cũng mở cho OWNER (service giới hạn đối tượng: chỉ OWNER và STAFF)
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/accounts")
                                .hasAnyRole(RoleType.SYSTEM_ADMIN.name(), RoleType.OWNER.name())
                        .requestMatchers(HttpMethod.PUT, "/api/v1/auth/accounts/*")
                                .hasAnyRole(RoleType.SYSTEM_ADMIN.name(), RoleType.OWNER.name())
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/auth/accounts/*")
                                .hasAnyRole(RoleType.SYSTEM_ADMIN.name(), RoleType.OWNER.name())
                        .requestMatchers("/api/v1/auth/accounts", "/api/v1/auth/accounts/**").hasRole(RoleType.SYSTEM_ADMIN.name())
                        .requestMatchers("/api/v1/admin/trash/accounts", "/api/v1/admin/trash/accounts/**").hasRole(RoleType.SYSTEM_ADMIN.name())

                        // 2b. Nhật ký & sức khỏe AI sync: SYSTEM_ADMIN (chỉ nhật ký hệ thống / AI sync) hoặc quyền nghiệp vụ tương ứng
                        .requestMatchers("/api/v1/admin/audit", "/api/v1/admin/audit/**")
                                .hasAnyAuthority(systemAdminRole, Permission.AUDIT_VIEW.authority())
                        .requestMatchers(HttpMethod.GET, "/api/v1/admin/products/*/ai-sync")
                                .hasAnyAuthority(systemAdminRole, Permission.PRODUCT_VIEW.authority())
                        .requestMatchers(HttpMethod.POST, "/api/v1/admin/products/*/ai-sync/retry")
                                .hasAnyAuthority(systemAdminRole, Permission.PRODUCT_PUBLISH.authority())
                        .requestMatchers(HttpMethod.POST, "/api/v1/admin/products/ai-sync/reindex")
                                .hasAnyAuthority(systemAdminRole, Permission.PRODUCT_PUBLISH.authority())

                        // 2c. Quản lý Vai trò nhân viên: PERM_ROLE_MANAGE (mặc định chỉ OWNER)
                        .requestMatchers("/api/v1/auth/roles", "/api/v1/auth/roles/**")
                                .hasAuthority(Permission.ROLE_MANAGE.authority())

                        // 3. Nhóm quyền nghiệp vụ cửa hàng: kiểm tra theo PERM_* (OWNER có toàn bộ; SYSTEM_ADMIN bị chặn 403)
                        .requestMatchers(HttpMethod.PUT, "/api/v1/admin/sourcing/settings")
                                .hasRole(RoleType.OWNER.name())
                        .requestMatchers("/api/v1/admin/sourcing/**")
                                .hasAnyAuthority(
                                        Permission.SOURCING_HANDLE.authority(),
                                        Permission.QUOTE_APPROVE.authority())
                        .requestMatchers("/api/v1/khuyen-mai", "/api/v1/khuyen-mai/**")
                                .hasAnyAuthority(Permission.PROMOTION_VIEW.authority(), Permission.PROMOTION_MANAGE.authority())
                        .requestMatchers("/api/v1/admin/**")
                                .hasAnyAuthority(
                                        Permission.PRODUCT_VIEW.authority(),
                                        Permission.PRODUCT_EDIT.authority(),
                                        Permission.PRODUCT_PUBLISH.authority(),
                                        Permission.PRODUCT_IMPORT.authority(),
                                        Permission.REVIEW_MODERATE.authority(),
                                        Permission.RETURN_VIEW.authority(),
                                        Permission.RETURN_PROCESS.authority(),
                                        Permission.RETURN_REFUND.authority(),
                                        Permission.TRASH_VIEW.authority(),
                                        Permission.TRASH_RESTORE.authority(),
                                        Permission.DATA_EXPORT.authority(),
                                        Permission.ORDER_VIEW.authority(),
                                        Permission.INVENTORY_VIEW.authority(),
                                        Permission.CUSTOMER_VIEW.authority())
                        .requestMatchers("/api/v1/categories/**").hasAuthority(Permission.CATEGORY_MANAGE.authority())
                        .requestMatchers("/api/v1/products/**")
                                .hasAnyAuthority(Permission.PRODUCT_EDIT.authority(), Permission.PRODUCT_DELETE.authority())

                        .requestMatchers("/api/v1/analytics", "/api/v1/analytics/**").hasAuthority(Permission.REPORT_VIEW.authority())
                        .requestMatchers("/api/v1/quan-tri", "/api/v1/quan-tri/**")
                                .hasAnyAuthority(Permission.CUSTOMER_VIEW.authority(), Permission.LOYALTY_ADJUST.authority())

                        // 4. Nhân sự, khách hàng & kho
                        .requestMatchers("/api/v1/users/employees", "/api/v1/users/employees/**")
                                .hasAnyAuthority(
                                        Permission.EMPLOYEE_VIEW.authority(),
                                        Permission.EMPLOYEE_CREATE.authority(),
                                        Permission.EMPLOYEE_EDIT.authority(),
                                        Permission.EMPLOYEE_DELETE.authority())
                        .requestMatchers("/api/v1/users/**")
                                .hasAnyAuthority(
                                        customerRole,
                                        Permission.CUSTOMER_VIEW.authority(),
                                        Permission.CUSTOMER_CREATE.authority(),
                                        Permission.CUSTOMER_EDIT.authority(),
                                        Permission.CUSTOMER_DELETE.authority())
                        .requestMatchers("/api/v1/inventory/**").hasAuthority(Permission.INVENTORY_VIEW.authority())

                        // 5. Khách hàng & Đơn hàng
                        .requestMatchers("/api/v1/orders/pos/**").hasAuthority(Permission.POS_USE.authority())
                        .requestMatchers(HttpMethod.GET, "/api/v1/orders/**")
                                .hasAnyAuthority(customerRole, Permission.ORDER_VIEW.authority())
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/orders/*/status")
                                .hasAuthority(Permission.ORDER_UPDATE_STATUS.authority())
                        .requestMatchers(HttpMethod.POST, "/api/v1/orders/*/cancel")
                                .hasAnyAuthority(customerRole, Permission.ORDER_CANCEL.authority())
                        .requestMatchers("/api/v1/cart/**").hasRole(RoleType.CUSTOMER.name())
                        .requestMatchers("/api/v1/orders/checkout").hasRole(RoleType.CUSTOMER.name())

                        // 6. Thanh toán & Hóa đơn
                        .requestMatchers(HttpMethod.POST, "/api/v1/payments/calculate")
                                .hasAnyAuthority(customerRole, Permission.POS_USE.authority(), Permission.ORDER_COLLECT_CASH.authority())
                        .requestMatchers(HttpMethod.POST, "/api/v1/payments/process")
                                .hasAnyAuthority(Permission.POS_USE.authority(), Permission.ORDER_COLLECT_CASH.authority())
                        .requestMatchers(HttpMethod.POST, "/api/v1/payments/reconcile")
                                .hasAuthority(Permission.ORDER_COLLECT_CASH.authority())
                        .requestMatchers("/api/v1/payments/attempts/**").hasRole(RoleType.CUSTOMER.name())
                        .requestMatchers("/api/v1/payments/stripe/checkout", "/api/v1/payments/vnpay/checkout")
                                .hasRole(RoleType.CUSTOMER.name())

                        // 7. Yêu cầu tìm hàng & Báo giá
                        .requestMatchers(HttpMethod.POST, "/api/v1/sourcing/images")
                                .hasAnyAuthority(
                                        customerRole,
                                        Permission.SOURCING_HANDLE.authority(),
                                        Permission.QUOTE_APPROVE.authority())
                        .requestMatchers(HttpMethod.GET, "/api/v1/sourcing/images/**")
                                .hasAnyAuthority(
                                        customerRole,
                                        Permission.SOURCING_HANDLE.authority(),
                                        Permission.QUOTE_APPROVE.authority(),
                                        Permission.ORDER_VIEW.authority())
                        .requestMatchers("/api/v1/sourcing/**").hasRole(RoleType.CUSTOMER.name())

                        // Mọi endpoint còn lại bắt buộc phải xác thực
                        .anyRequest().authenticated())
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(demoReadOnlyFilter, JwtAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public FilterRegistrationBean<DemoReadOnlyFilter> demoReadOnlyFilterRegistration(DemoReadOnlyFilter filter) {
        FilterRegistrationBean<DemoReadOnlyFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(List.of("*"));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
