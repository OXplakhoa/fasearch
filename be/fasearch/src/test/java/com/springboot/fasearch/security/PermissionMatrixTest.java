package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.objenesis.ObjenesisStd;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authorization.AuthorizationResult;
import org.springframework.security.authorization.method.PreAuthorizeAuthorizationManager;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.util.SimpleMethodInvocation;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Bảng endpoint -> quyền là NGUỒN SỰ THẬT của phân quyền hai tầng (ADR 0003).
 *
 * <p>Mỗi endpoint của mọi @RestController phải có trong bảng (endpoint mới chưa phân loại làm test đỏ).
 * Với từng endpoint, biểu thức @PreAuthorize THẬT được chạy cho: OWNER (mọi quyền nghiệp vụ),
 * SYSTEM_ADMIN (chỉ hệ thống, không có PERM_* nào), STAFF mặc định (V27+V28), STAFF rỗng,
 * STAFF chỉ có đúng quyền cần, STAFF có mọi quyền trừ quyền cần, và CUSTOMER.
 */
class PermissionMatrixTest {

    enum Kind { PERM_ALL, PERM_ANY, SHARED_ANY, SYSTEM_ADMIN_ONLY, SYSTEM_OR_OWNER, OWNER_ONLY, SYSTEM_OR_PERM, CUSTOMER_ONLY, OPEN }

    record Rule(Kind kind, Set<Permission> perms) {
        static Rule all(Permission... p) { return new Rule(Kind.PERM_ALL, EnumSet.copyOf(Arrays.asList(p))); }
        static Rule any(Permission... p) { return new Rule(Kind.PERM_ANY, EnumSet.copyOf(Arrays.asList(p))); }
        static Rule shared(Permission... p) { return new Rule(Kind.SHARED_ANY, EnumSet.copyOf(Arrays.asList(p))); }
        static Rule systemAdmin() { return new Rule(Kind.SYSTEM_ADMIN_ONLY, EnumSet.noneOf(Permission.class)); }
        static Rule systemOrOwner() { return new Rule(Kind.SYSTEM_OR_OWNER, EnumSet.noneOf(Permission.class)); }
        static Rule ownerOnly() { return new Rule(Kind.OWNER_ONLY, EnumSet.noneOf(Permission.class)); }
        static Rule systemOr(Permission... p) { return new Rule(Kind.SYSTEM_OR_PERM, EnumSet.copyOf(Arrays.asList(p))); }
        static Rule customer() { return new Rule(Kind.CUSTOMER_ONLY, EnumSet.noneOf(Permission.class)); }
        /** Công khai, hoặc chỉ cần đăng nhập (my-info, đổi mật khẩu, lịch sử tìm kiếm...): ngoài phạm vi PERM_*. */
        static Rule open() { return new Rule(Kind.OPEN, EnumSet.noneOf(Permission.class)); }
    }

    static final Map<String, Rule> TABLE = new LinkedHashMap<>();

    private static void put(String key, Rule rule) {
        if (TABLE.put(key, rule) != null) {
            throw new IllegalStateException("trùng khóa " + key);
        }
    }

    static {
        // ---- Đơn hàng / POS / thanh toán
        put("GET /api/v1/orders", Rule.shared(Permission.ORDER_VIEW));
        put("GET /api/v1/orders/{id}", Rule.shared(Permission.ORDER_VIEW));
        put("PATCH /api/v1/orders/{id}/status", Rule.all(Permission.ORDER_UPDATE_STATUS));
        put("POST /api/v1/orders/{id}/cancel", Rule.shared(Permission.ORDER_CANCEL));
        put("POST /api/v1/orders/pos/draft", Rule.all(Permission.POS_USE));
        put("POST /api/v1/orders/pos/{orderId}/quote", Rule.all(Permission.POS_USE));
        put("GET /api/v1/orders/pos/drafts", Rule.all(Permission.POS_USE));
        put("GET /api/v1/orders/pos/drafts/{id}", Rule.all(Permission.POS_USE));
        put("POST /api/v1/orders/pos/drafts/{id}/cancel", Rule.all(Permission.POS_USE));
        put("GET /api/v1/orders/pos/receipts/{id}", Rule.all(Permission.POS_USE));
        put("GET /api/v1/orders/pos/customers", Rule.all(Permission.POS_USE));
        put("GET /api/v1/products/pos-lookup", Rule.all(Permission.POS_USE));
        put("GET /api/v1/products/pos-search", Rule.all(Permission.POS_USE));
        put("POST /api/v1/payments/calculate", Rule.shared(Permission.POS_USE, Permission.ORDER_COLLECT_CASH));
        put("POST /api/v1/payments/process", Rule.any(Permission.POS_USE, Permission.ORDER_COLLECT_CASH));
        put("POST /api/v1/payments/reconcile", Rule.all(Permission.ORDER_COLLECT_CASH));
        put("POST /api/v1/orders/checkout", Rule.customer());
        put("POST /api/v1/orders/calculate-shipping-fee", Rule.customer());

        put("GET /api/v1/returns/orders/{orderId}", Rule.customer());
        put("POST /api/v1/returns", Rule.customer());
        put("GET /api/v1/returns/{id}", Rule.customer());
        put("POST /api/v1/returns/{id}/withdraw", Rule.customer());
        put("GET /api/v1/returns/{id}/photos/{position}", Rule.customer());
        put("GET /api/v1/admin/returns", Rule.all(Permission.RETURN_VIEW));
        put("GET /api/v1/admin/returns/{id}", Rule.all(Permission.RETURN_VIEW));
        put("GET /api/v1/admin/returns/{id}/photos/{position}", Rule.all(Permission.RETURN_VIEW));
        put("POST /api/v1/admin/returns/{id}/decision", Rule.all(Permission.RETURN_PROCESS));
        put("POST /api/v1/admin/returns/{id}/receive", Rule.all(Permission.RETURN_PROCESS));
        put("POST /api/v1/admin/returns/{id}/refund", Rule.all(Permission.RETURN_REFUND));

        put("GET /api/v1/notifications/preferences", Rule.customer());
        put("PUT /api/v1/notifications/preferences", Rule.customer());
        put("GET /api/v1/notifications/favorites", Rule.customer());
        put("PUT /api/v1/notifications/favorites/{productId}", Rule.customer());
        put("GET /api/v1/admin/notifications", Rule.any(Permission.ORDER_VIEW, Permission.RETURN_VIEW, Permission.INVENTORY_VIEW));
        put("POST /api/v1/admin/notifications/{id}/read", Rule.any(Permission.ORDER_VIEW, Permission.RETURN_VIEW, Permission.INVENTORY_VIEW));
        put("GET /api/v1/back-in-stock-alerts", Rule.customer());
        put("DELETE /api/v1/back-in-stock-alerts/{id}", Rule.customer());

        // ---- Nhật ký: SYSTEM_ADMIN (chỉ đối tượng hệ thống) hoặc STAFF/OWNER có PERM_AUDIT_VIEW
        put("GET /api/v1/admin/audit", Rule.systemOr(Permission.AUDIT_VIEW));
        put("GET /api/v1/admin/audit/{id}", Rule.systemOr(Permission.AUDIT_VIEW));
        put("GET /api/v1/admin/audit/export", Rule.systemOr(Permission.AUDIT_VIEW, Permission.DATA_EXPORT));

        // ---- Khách hàng
        put("GET /api/v1/users/customers", Rule.all(Permission.CUSTOMER_VIEW));
        put("GET /api/v1/users/customers/{id}", Rule.shared(Permission.CUSTOMER_VIEW));
        put("POST /api/v1/users/customers", Rule.all(Permission.CUSTOMER_CREATE));
        put("PATCH/PUT /api/v1/users/customers/{id}", Rule.shared(Permission.CUSTOMER_EDIT));
        put("DELETE /api/v1/users/customers/{id}", Rule.all(Permission.CUSTOMER_DELETE));
        put("GET /api/v1/thanh-vien/khach-hang/{customerId}", Rule.all(Permission.CUSTOMER_VIEW));

        // ---- Nhân sự
        put("GET /api/v1/users/employees", Rule.all(Permission.EMPLOYEE_VIEW));
        put("GET /api/v1/users/employees/{id}", Rule.all(Permission.EMPLOYEE_VIEW));
        put("POST /api/v1/users/employees", Rule.all(Permission.EMPLOYEE_CREATE));
        put("PATCH/PUT /api/v1/users/employees/{id}", Rule.all(Permission.EMPLOYEE_EDIT));
        put("DELETE /api/v1/users/employees/{id}", Rule.all(Permission.EMPLOYEE_DELETE));

        // ---- Sản phẩm
        for (String k : List.of("GET /api/v1/admin/collections", "GET /api/v1/admin/collections/{id}/products",
                "POST /api/v1/admin/collections", "PUT /api/v1/admin/collections/{id}",
                "PUT /api/v1/admin/collections/{id}/products", "DELETE /api/v1/admin/collections/{id}")) {
            put(k, Rule.all(Permission.PRODUCT_EDIT));
        }
        for (String k : List.of("GET /api/v1/admin/sale-campaigns", "GET /api/v1/admin/sale-campaigns ?!page&!size&!q&!state",
                "GET /api/v1/admin/sale-campaigns/{id}/items")) {
            put(k, Rule.any(Permission.PRODUCT_VIEW, Permission.PRODUCT_EDIT));
        }
        for (String k : List.of("POST /api/v1/admin/sale-campaigns", "PUT /api/v1/admin/sale-campaigns/{id}",
                "PUT /api/v1/admin/sale-campaigns/{id}/items", "DELETE /api/v1/admin/sale-campaigns/{id}")) {
            put(k, Rule.all(Permission.PRODUCT_EDIT));
        }
        put("POST /api/v1/products", Rule.all(Permission.PRODUCT_EDIT));
        put("PATCH/PUT /api/v1/products/{id}", Rule.all(Permission.PRODUCT_EDIT));
        put("DELETE /api/v1/products/{id}", Rule.all(Permission.PRODUCT_DELETE));
        put("POST /api/v1/products/{productId}/variants", Rule.all(Permission.PRODUCT_EDIT));
        put("PATCH/PUT /api/v1/products/variants/{variantId}", Rule.all(Permission.PRODUCT_EDIT));
        put("DELETE /api/v1/products/variants/{variantId}", Rule.all(Permission.PRODUCT_DELETE));
        put("GET /api/v1/products/variants/{skuId}/barcode", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/products/variants/{skuId}/barcode/image", Rule.all(Permission.PRODUCT_VIEW));
        put("POST /api/v1/products/{id}/image", Rule.all(Permission.PRODUCT_EDIT));
        put("DELETE /api/v1/products/{id}/image", Rule.all(Permission.PRODUCT_EDIT));
        put("POST /api/v1/admin/products/drafts", Rule.all(Permission.PRODUCT_EDIT));
        put("PUT /api/v1/admin/products/drafts/{draftId}", Rule.all(Permission.PRODUCT_EDIT));
        put("DELETE /api/v1/admin/products/drafts/{draftId}", Rule.all(Permission.PRODUCT_EDIT));
        put("POST /api/v1/admin/products/drafts/{draftId}/images", Rule.all(Permission.PRODUCT_EDIT));
        put("GET /api/v1/admin/products/drafts", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/products/drafts/{draftId}", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/products/drafts/{draftId}/images/{fileName}", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/products/{productId}/ai-sync", Rule.systemOr(Permission.PRODUCT_VIEW));
        put("POST /api/v1/admin/products/drafts/{draftId}/publish", Rule.all(Permission.PRODUCT_PUBLISH));
        put("POST /api/v1/admin/products/{productId}/unpublish", Rule.all(Permission.PRODUCT_PUBLISH));
        put("POST /api/v1/admin/products/{productId}/ai-sync/retry", Rule.systemOr(Permission.PRODUCT_PUBLISH));
        put("POST /api/v1/admin/products/ai-sync/reindex", Rule.systemOr(Permission.PRODUCT_PUBLISH));
        // T5 catalog enrichment: review rows use CATALOG_ENRICH_REVIEW, translation rows TRANSLATION_EDIT, size charts PRODUCT_EDIT
        put("GET /api/v1/admin/catalog/taxonomy", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/catalog/ai-jobs", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/catalog/products/{productId}/attributes", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/catalog/products/{productId}/translations", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/size-charts", Rule.all(Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/size-charts/{id}", Rule.all(Permission.PRODUCT_VIEW));
        put("DELETE /api/v1/admin/size-charts/{id}", Rule.all(Permission.PRODUCT_EDIT));
        put("POST /api/v1/admin/catalog/enrichment/import", Rule.all(Permission.CATALOG_ENRICH_REVIEW));
        put("POST /api/v1/admin/catalog/enrichment/import/raw", Rule.all(Permission.CATALOG_ENRICH_REVIEW));
        put("POST /api/v1/admin/catalog/products/{productId}/attributes/accept-all", Rule.all(Permission.CATALOG_ENRICH_REVIEW));
        put("POST /api/v1/admin/catalog/products/{productId}/attributes/{attributeCode}/accept", Rule.all(Permission.CATALOG_ENRICH_REVIEW));
        put("POST /api/v1/admin/catalog/products/{productId}/enrichment/enqueue", Rule.all(Permission.CATALOG_ENRICH_REVIEW));
        put("POST /api/v1/admin/catalog/products/{productId}/translations/enqueue", Rule.all(Permission.TRANSLATION_EDIT));
        put("POST /api/v1/admin/catalog/translations/enqueue-all", Rule.all(Permission.TRANSLATION_EDIT));
        put("POST /api/v1/admin/size-charts", Rule.all(Permission.PRODUCT_EDIT));
        put("PUT /api/v1/admin/catalog/products/{productId}/attributes", Rule.all(Permission.CATALOG_ENRICH_REVIEW));
        put("PUT /api/v1/admin/catalog/products/{productId}/translations/{lang}", Rule.all(Permission.TRANSLATION_EDIT));
        put("PUT /api/v1/admin/size-charts/{id}", Rule.all(Permission.PRODUCT_EDIT));
        put("GET /api/v1/products/attribute-facets", Rule.open());
        put("GET /api/v1/products/{id}/size-chart", Rule.open());
        put("POST /api/v1/products/{id}/size-advice", Rule.open());
        put("POST /api/v1/admin/products/import-url", Rule.all(Permission.PRODUCT_IMPORT));
        put("POST /api/v1/admin/csv/products/import", Rule.all(Permission.PRODUCT_IMPORT));
        put("GET /api/v1/admin/csv/products/template", Rule.all(Permission.PRODUCT_IMPORT));
        put("POST /api/v1/categories", Rule.all(Permission.CATEGORY_MANAGE));
        put("PATCH/PUT /api/v1/categories/{id}", Rule.all(Permission.CATEGORY_MANAGE));
        put("DELETE /api/v1/categories/{id}", Rule.all(Permission.CATEGORY_MANAGE));
        put("GET /api/v1/admin/reviews", Rule.all(Permission.REVIEW_MODERATE));
        put("PATCH /api/v1/admin/reviews/{reviewId}/visibility", Rule.all(Permission.REVIEW_MODERATE));
        put("PUT /api/v1/admin/reviews/{reviewId}/reply", Rule.all(Permission.REVIEW_MODERATE));
        put("DELETE /api/v1/admin/reviews/{reviewId}/reply", Rule.all(Permission.REVIEW_MODERATE));

        // ---- Kho
        for (String p : List.of("/stock", "/stock-summary", "/stock/{skuId}", "/import-receipts", "/import-receipts/{id}",
                "/export-receipts", "/export-receipts/{id}", "/stocktakes", "/stocktakes/{id}")) {
            put("GET /api/v1/inventory" + p, Rule.all(Permission.INVENTORY_VIEW));
        }
        put("POST /api/v1/inventory/import-receipts", Rule.all(Permission.INVENTORY_VIEW, Permission.INVENTORY_RECEIPT_CREATE));
        put("POST /api/v1/inventory/export-receipts", Rule.all(Permission.INVENTORY_VIEW, Permission.INVENTORY_RECEIPT_CREATE));
        put("POST /api/v1/inventory/stocktakes", Rule.all(Permission.INVENTORY_VIEW, Permission.STOCKTAKE_CREATE));
        for (String p : List.of("/stock/{skuId}/threshold", "/import-receipts/{id}/reversal",
                "/export-receipts/{id}/reversal", "/stocktakes/{id}/decision")) {
            put("POST /api/v1/inventory" + p, Rule.all(Permission.INVENTORY_VIEW, Permission.INVENTORY_RECONCILE));
        }
        put("GET /api/v1/products/variants/scan-lookup", Rule.all(Permission.INVENTORY_VIEW));

        // ---- Khuyến mãi
        put("GET /api/v1/khuyen-mai", Rule.all(Permission.PROMOTION_VIEW));
        put("GET /api/v1/khuyen-mai/{id}", Rule.all(Permission.PROMOTION_VIEW));
        put("POST /api/v1/khuyen-mai", Rule.all(Permission.PROMOTION_MANAGE));
        put("PUT /api/v1/khuyen-mai/{id}", Rule.all(Permission.PROMOTION_MANAGE));
        put("POST /api/v1/khuyen-mai/{id}/codes", Rule.all(Permission.PROMOTION_MANAGE));
        put("GET /api/v1/khuyen-mai/{id}/codes", Rule.all(Permission.PROMOTION_VIEW));
        put("PUT /api/v1/khuyen-mai/{id}/codes/{codeId}/status", Rule.all(Permission.PROMOTION_MANAGE));

        // ---- Điểm
        put("GET /api/v1/thanh-vien/chinh-sach", Rule.all(Permission.LOYALTY_POLICY_VIEW));
        put("GET /api/v1/thanh-vien/chinh-sach/hang", Rule.all(Permission.LOYALTY_POLICY_VIEW));
        put("GET /api/v1/thanh-vien/chinh-sach/hien-tai", Rule.all(Permission.LOYALTY_POLICY_VIEW));
        put("POST /api/v1/thanh-vien/chinh-sach", Rule.all(Permission.LOYALTY_POLICY_MANAGE));
        put("PUT /api/v1/thanh-vien/chinh-sach/{policyId}", Rule.all(Permission.LOYALTY_POLICY_MANAGE));
        put("PUT /api/v1/thanh-vien/chinh-sach/hang/{tierId}", Rule.all(Permission.LOYALTY_POLICY_MANAGE));
        put("POST /api/v1/quan-tri/thanh-vien/mo-dau", Rule.ownerOnly());
        put("GET /api/v1/quan-tri/thanh-vien/khach-hang/{customerId}/lich-su", Rule.all(Permission.CUSTOMER_VIEW));
        put("POST /api/v1/quan-tri/thanh-vien/khach-hang/{customerId}/dieu-chinh", Rule.all(Permission.LOYALTY_ADJUST));
        put("GET /api/v1/quan-tri/thanh-vien/don-hang/{orderId}/tinh-lai-diem", Rule.all(Permission.LOYALTY_ADJUST));
        put("POST /api/v1/quan-tri/thanh-vien/don-hang/{orderId}/tinh-lai-diem", Rule.all(Permission.LOYALTY_ADJUST));
        put("GET /api/v1/thanh-vien", Rule.customer());
        put("GET /api/v1/thanh-vien/chinh-sach-cua-toi", Rule.customer());
        put("GET /api/v1/thanh-vien/lich-su", Rule.customer());

        // ---- Report / Export CSV
        put("GET /api/v1/analytics/revenue", Rule.all(Permission.REPORT_VIEW));
        put("GET /api/v1/analytics/top-products", Rule.all(Permission.REPORT_VIEW));
        put("GET /api/v1/analytics/inventory-movement", Rule.all(Permission.REPORT_VIEW));
        put("GET /api/v1/analytics/overview", Rule.all(Permission.REPORT_VIEW));
        put("GET /api/v1/admin/csv/products", Rule.all(Permission.DATA_EXPORT, Permission.PRODUCT_VIEW));
        put("GET /api/v1/admin/csv/stock", Rule.all(Permission.DATA_EXPORT, Permission.INVENTORY_VIEW));
        put("GET /api/v1/admin/csv/orders", Rule.all(Permission.DATA_EXPORT, Permission.ORDER_VIEW));
        put("GET /api/v1/admin/csv/customers", Rule.all(Permission.DATA_EXPORT, Permission.CUSTOMER_VIEW));

        // ---- Thùng rác
        for (String k : List.of("products", "variants", "categories", "customers", "employees")) {
            put("GET /api/v1/admin/trash/" + k, Rule.all(Permission.TRASH_VIEW));
            put("POST /api/v1/admin/trash/" + k + "/{id}/restore", Rule.all(Permission.TRASH_RESTORE));
        }
        put("GET /api/v1/admin/trash/accounts", Rule.systemAdmin());
        put("POST /api/v1/admin/trash/accounts/{id}/restore", Rule.systemAdmin());

        // ---- Tìm hàng & Báo giá (Sourcing)
        put("POST /api/v1/sourcing/images", Rule.shared(Permission.SOURCING_HANDLE, Permission.QUOTE_APPROVE));
        put("GET /api/v1/sourcing/images/{fileName}", Rule.shared(Permission.SOURCING_HANDLE, Permission.QUOTE_APPROVE, Permission.ORDER_VIEW));
        for (String k : List.of("POST /api/v1/sourcing/requests", "GET /api/v1/sourcing/requests",
                "GET /api/v1/sourcing/requests/{id}", "POST /api/v1/sourcing/requests/{id}/messages",
                "POST /api/v1/sourcing/requests/{id}/cancel",
                "POST /api/v1/sourcing/requests/{id}/quotes/{quoteId}/accept",
                "POST /api/v1/sourcing/requests/{id}/quotes/{quoteId}/decline")) {
            put(k, Rule.customer());
        }
        put("GET /api/v1/admin/sourcing/requests/{id}/deposit-attempts", Rule.all(Permission.QUOTE_APPROVE));
        put("POST /api/v1/admin/sourcing/deposit-attempts/{attemptId}/refund", Rule.all(Permission.QUOTE_APPROVE));
        put("GET /api/v1/admin/sourcing/requests", Rule.any(Permission.SOURCING_HANDLE, Permission.QUOTE_APPROVE));
        put("GET /api/v1/admin/sourcing/requests/{id}", Rule.any(Permission.SOURCING_HANDLE, Permission.QUOTE_APPROVE));
        put("POST /api/v1/admin/sourcing/requests/{id}/messages", Rule.all(Permission.SOURCING_HANDLE));
        put("POST /api/v1/admin/sourcing/requests/{id}/close", Rule.all(Permission.SOURCING_HANDLE));
        put("POST /api/v1/admin/sourcing/requests/{id}/mark-ordered", Rule.all(Permission.SOURCING_HANDLE));
        put("POST /api/v1/admin/sourcing/requests/{id}/quotes", Rule.all(Permission.SOURCING_HANDLE));
        put("PUT /api/v1/admin/sourcing/quotes/{quoteId}", Rule.all(Permission.SOURCING_HANDLE));
        put("POST /api/v1/admin/sourcing/quotes/{quoteId}/approve", Rule.all(Permission.QUOTE_APPROVE));
        put("GET /api/v1/admin/sourcing/settings", Rule.any(Permission.SOURCING_HANDLE, Permission.QUOTE_APPROVE));
        put("PUT /api/v1/admin/sourcing/settings", Rule.ownerOnly());

        // ---- Vai trò nhân viên (PERM_ROLE_MANAGE, mặc định chỉ OWNER)
        put("GET /api/v1/auth/roles/permissions-catalog", Rule.all(Permission.ROLE_MANAGE));
        put("GET /api/v1/auth/roles", Rule.all(Permission.ROLE_MANAGE));
        put("GET /api/v1/auth/roles/{id}", Rule.all(Permission.ROLE_MANAGE));
        put("POST /api/v1/auth/roles", Rule.all(Permission.ROLE_MANAGE));
        put("PUT /api/v1/auth/roles/{id}", Rule.all(Permission.ROLE_MANAGE));
        put("DELETE /api/v1/auth/roles/{id}", Rule.all(Permission.ROLE_MANAGE));
        put("GET /api/v1/auth/roles/staff-accounts", Rule.all(Permission.ROLE_MANAGE));
        put("GET /api/v1/auth/roles/accounts/{accountId}", Rule.all(Permission.ROLE_MANAGE));
        put("PUT /api/v1/auth/roles/accounts/{accountId}", Rule.all(Permission.ROLE_MANAGE));

        // ---- Tài khoản đăng nhập & quản trị hệ thống: CHỈ SYSTEM_ADMIN
        put("GET /api/v1/auth/accounts", Rule.systemAdmin());
        put("POST /api/v1/auth/accounts", Rule.systemOrOwner());
        put("PATCH/PUT /api/v1/auth/accounts/{id}", Rule.systemOrOwner());
        put("DELETE /api/v1/auth/accounts/{id}", Rule.systemAdmin());
        put("GET /api/v1/admin/system/health", Rule.systemAdmin());
        put("GET /api/v1/admin/system/backups", Rule.systemAdmin());
        put("POST /api/v1/admin/system/backups", Rule.systemAdmin());
        put("GET /api/v1/admin/system/backups/restore-status", Rule.systemAdmin());
        put("GET /api/v1/admin/system/backups/restore-progress", Rule.open());
        put("GET /api/v1/admin/system/backups/{id}", Rule.systemAdmin());
        put("GET /api/v1/admin/system/backups/{id}/download", Rule.systemAdmin());
        put("POST /api/v1/admin/system/backups/{id}/restore", Rule.systemAdmin());
        put("DELETE /api/v1/admin/system/backups/{id}", Rule.systemAdmin());

        // ---- Khách hàng (cửa hàng)
        for (String k : List.of("GET /api/v1/cart", "POST /api/v1/cart/quote", "POST /api/v1/cart/items",
                "PUT /api/v1/cart/items/{skuId}", "DELETE /api/v1/cart/items/{skuId}", "DELETE /api/v1/cart",
                "GET /api/v1/shipping/maps/autocomplete", "GET /api/v1/shipping/maps/geocode",
                "POST /api/v1/payments/attempts", "GET /api/v1/payments/attempts/{id}",
                "POST /api/v1/payments/stripe/checkout", "POST /api/v1/payments/vnpay/checkout",
                "GET /api/v1/reviews/products/{productId}/me", "POST /api/v1/reviews/products/{productId}",
                "PUT /api/v1/reviews/products/{productId}", "DELETE /api/v1/reviews/products/{productId}")) {
            put(k, Rule.customer());
        }

        // ---- Công khai / chỉ cần đăng nhập
        for (String k : List.of("GET /api/v1/products", "GET /api/v1/products/{id}", "GET /api/v1/products/{id}/related",
                "GET /api/v1/products/images/{fileName}", "GET /api/v1/products/{productId}/variants",
                "GET /api/v1/products/variants/{variantId}", "GET /api/v1/categories", "GET /api/v1/categories/{id}",
                "GET /api/v1/categories/with-counts", "GET /api/v1/brands", "GET /api/v1/brands/{slug}/logo",
                "GET /api/v1/collections", "GET /api/v1/collections/{slug}", "GET /api/v1/collections/{slug}/products",
                "GET /api/v1/sale-campaigns", "GET /api/v1/sale-campaigns/{slug}", "GET /api/v1/sale-campaigns/{slug}/products",
                "GET /api/v1/promotions", "GET /api/v1/payments/methods", "POST /api/v1/payments/stripe/webhook",
                "GET /api/v1/payments/vnpay/return", "GET /api/v1/payments/vnpay/ipn",
                "GET /api/v1/reviews/products/{productId}", "GET /api/v1/reviews/products/{productId}/summary",
                "GET /api/v1/search/images/{fileName}", "POST /api/v1/search/text", "POST /api/v1/search/image",
                "POST /api/v1/search/multimodal",
                "POST /api/v1/account/search-history", "GET /api/v1/account/search-history",
                "DELETE /api/v1/account/search-history/{id}", "POST /api/v1/account/favorites",
                "DELETE /api/v1/account/favorites/{productId}", "GET /api/v1/account/favorites",
                "POST /api/v1/auth/login", "POST /api/v1/auth/register", "GET /api/v1/auth/my-info",
                "POST /api/v1/auth/change-password", "POST /api/v1/auth/password/forgot",
                "POST /api/v1/auth/password/otp/verify",
                "POST /api/v1/auth/password/reset", "POST /api/v1/auth/email/verification-request",
                "POST /api/v1/auth/email/verify",
                "POST /api/v1/back-in-stock-alerts",
                "POST /api/v1/back-in-stock-alerts/confirm",
                "POST /api/v1/back-in-stock-alerts/unsubscribe")) {
            put(k, Rule.open());
        }
    }

    record Endpoint(String key, Class<?> controller, Method method) {
    }

    static List<Endpoint> endpoints;
    static final PreAuthorizeAuthorizationManager MANAGER = new PreAuthorizeAuthorizationManager();
    static final ObjenesisStd OBJENESIS = new ObjenesisStd();

    @BeforeAll
    static void scan() throws Exception {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(RestController.class));
        endpoints = new ArrayList<>();
        for (var bd : scanner.findCandidateComponents("com.springboot.fasearch")) {
            Class<?> type = Class.forName(bd.getBeanClassName());
            RequestMapping base = AnnotatedElementUtils.findMergedAnnotation(type, RequestMapping.class);
            String prefix = base == null || base.path().length == 0 ? "" : base.path()[0];
            for (Method m : type.getDeclaredMethods()) {
                RequestMapping rm = AnnotatedElementUtils.findMergedAnnotation(m, RequestMapping.class);
                if (rm == null) {
                    continue;
                }
                String sub = rm.path().length == 0 ? "" : rm.path()[0];
                String verbs = Arrays.stream(rm.method()).map(Enum::name).collect(Collectors.joining("/"));
                String params = rm.params().length == 0 ? "" : " ?" + String.join("&", rm.params());
                endpoints.add(new Endpoint(verbs + " " + prefix + sub + params, type, m));
            }
        }
    }

    private static boolean granted(Endpoint e, Collection<? extends GrantedAuthority> authorities) {
        Authentication auth = UsernamePasswordAuthenticationToken.authenticated("tester", null, authorities);
        Object target = OBJENESIS.newInstance(e.controller());
        AuthorizationResult result = MANAGER.authorize(() -> auth, new SimpleMethodInvocation(target, e.method()));
        return result == null || result.isGranted();
    }

    @Test
    void everyEndpointIsClassifiedAndEveryRowExists() {
        Set<String> found = endpoints.stream().map(Endpoint::key).collect(Collectors.toCollection(TreeSet::new));
        Set<String> unknown = new TreeSet<>(found);
        unknown.removeAll(TABLE.keySet());
        Set<String> stale = new TreeSet<>(TABLE.keySet());
        stale.removeAll(found);
        assertTrue(unknown.isEmpty(), "Endpoint chưa có trong bảng quyền: " + unknown);
        assertTrue(stale.isEmpty(), "Dòng trong bảng quyền không còn endpoint: " + stale);
        assertEquals(found.size(), endpoints.size(), "trùng endpoint");
    }

    @Test
    void everyCatalogPermissionGuardsAtLeastOneEndpoint() {
        Set<Permission> used = EnumSet.noneOf(Permission.class);
        TABLE.values().forEach(r -> used.addAll(r.perms()));
        Set<Permission> unused = EnumSet.allOf(Permission.class);
        unused.removeAll(used);
        unused.removeAll(Permission.RESERVED_FOR_UPCOMING_MODULES);
        assertTrue(unused.isEmpty(), "Quyền không bảo vệ endpoint nào: " + unused);
    }

    @TestFactory
    Stream<DynamicTest> matrix() {
        return endpoints.stream().filter(e -> TABLE.containsKey(e.key())).map(e -> DynamicTest.dynamicTest(e.key(), () -> {
            Rule rule = TABLE.get(e.key());
            switch (rule.kind()) {
                case PERM_ALL, PERM_ANY, SHARED_ANY -> {
                    assertTrue(granted(e, TestAuthorities.owner()), "OWNER");
                    assertFalse(granted(e, TestAuthorities.systemAdmin()), "SYSTEM_ADMIN không có quyền nghiệp vụ");
                    assertFalse(granted(e, TestAuthorities.staff(Set.of())), "Nhân viên không quyền nào");
                    boolean defaultsCover = Permission.staffDefaults().containsAll(rule.perms())
                            || (rule.kind() != Kind.PERM_ALL
                                    && rule.perms().stream().anyMatch(Permission.staffDefaults()::contains));
                    assertEquals(defaultsCover, granted(e, TestAuthorities.staffDefaults()), "Nhân viên mặc định (V27+V28)");
                    if (rule.kind() == Kind.PERM_ALL) {
                        assertTrue(granted(e, TestAuthorities.staff(rule.perms())), "Nhân viên có đúng quyền cần");
                        for (Permission p : rule.perms()) {
                            assertFalse(granted(e, TestAuthorities.staffAllExcept(p)), "Nhân viên thiếu " + p);
                        }
                        assertFalse(granted(e, TestAuthorities.customer()), "khách hàng");
                    } else {
                        for (Permission p : rule.perms()) {
                            assertTrue(granted(e, TestAuthorities.staff(Set.of(p))), "Nhân viên chỉ có " + p);
                        }
                        assertFalse(granted(e, TestAuthorities.staffAllExcept(rule.perms().toArray(Permission[]::new))),
                                "Nhân viên thiếu mọi quyền " + rule.perms());
                        assertEquals(rule.kind() == Kind.SHARED_ANY, granted(e, TestAuthorities.customer()), "khách hàng chỉ dùng endpoint dùng chung");
                    }
                }
                case SYSTEM_ADMIN_ONLY -> {
                    assertTrue(granted(e, TestAuthorities.systemAdmin()), "SYSTEM_ADMIN");
                    assertFalse(granted(e, TestAuthorities.owner()), "OWNER không vào mục hệ thống");
                    assertFalse(granted(e, TestAuthorities.staffAllExcept()), "Nhân viên có MỌI quyền vẫn bị từ chối");
                    assertFalse(granted(e, TestAuthorities.customer()), "khách hàng");
                }
                case SYSTEM_OR_OWNER -> {
                    assertTrue(granted(e, TestAuthorities.systemAdmin()), "SYSTEM_ADMIN");
                    assertTrue(granted(e, TestAuthorities.owner()), "OWNER (service giới hạn đối tượng)");
                    assertFalse(granted(e, TestAuthorities.staffAllExcept()), "Nhân viên có MỌI quyền vẫn bị từ chối");
                    assertFalse(granted(e, TestAuthorities.customer()), "khách hàng");
                }
                case OWNER_ONLY -> {
                    assertTrue(granted(e, TestAuthorities.owner()), "OWNER");
                    assertFalse(granted(e, TestAuthorities.systemAdmin()), "SYSTEM_ADMIN");
                    assertFalse(granted(e, TestAuthorities.staffAllExcept()), "Nhân viên có MỌI quyền vẫn bị từ chối");
                    assertFalse(granted(e, TestAuthorities.customer()), "khách hàng");
                }
                case SYSTEM_OR_PERM -> {
                    assertTrue(granted(e, TestAuthorities.systemAdmin()), "SYSTEM_ADMIN");
                    assertTrue(granted(e, TestAuthorities.owner()), "OWNER");
                    assertFalse(granted(e, TestAuthorities.staff(Set.of())), "Nhân viên không quyền nào");
                    assertTrue(granted(e, TestAuthorities.staff(rule.perms())), "Nhân viên có đúng quyền cần");
                    for (Permission p : rule.perms()) {
                        assertFalse(granted(e, TestAuthorities.staffAllExcept(p)), "Nhân viên thiếu " + p);
                    }
                    assertFalse(granted(e, TestAuthorities.customer()), "khách hàng");
                }
                case CUSTOMER_ONLY -> {
                    assertTrue(granted(e, TestAuthorities.customer()), "khách hàng");
                    assertFalse(granted(e, TestAuthorities.systemAdmin()), "SYSTEM_ADMIN");
                    assertFalse(granted(e, TestAuthorities.staffAllExcept()), "Nhân viên");
                }
                case OPEN -> {
                    assertEquals(granted(e, TestAuthorities.staff(Set.of())), granted(e, TestAuthorities.staffAllExcept()),
                            "endpoint mở không được phụ thuộc PERM_*");
                }
                default -> fail("loại quy tắc lạ");
            }
        }));
    }

    /** Seed V27+V28 khớp đúng Permission.staffDefaults(). */
    @Test
    void v27SeedMatchesStaffDefaults() throws Exception {
        String sql = Files.readString(Path.of("src/main/resources/db/migration/V27__role_permissions.sql"))
                + Files.readString(Path.of("src/main/resources/db/migration/V28__order_returns.sql"));
        Matcher m = Pattern.compile("\\('([A-Z_]+)'\\)").matcher(sql);
        Set<String> seeded = new TreeSet<>();
        while (m.find()) {
            seeded.add(m.group(1));
        }
        Set<String> expected = Permission.staffDefaults().stream().map(Enum::name).collect(Collectors.toCollection(TreeSet::new));
        assertEquals(expected, seeded);
        assertFalse(seeded.contains(Permission.LOYALTY_ADJUST.name()));
        assertFalse(seeded.contains(Permission.RETURN_REFUND.name()));
        assertFalse(seeded.contains(Permission.ROLE_MANAGE.name()));
    }
}
