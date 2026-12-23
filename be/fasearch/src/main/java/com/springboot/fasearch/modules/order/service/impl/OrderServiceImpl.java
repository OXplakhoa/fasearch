package com.springboot.fasearch.modules.order.service.impl;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.search.SearchTextNormalizer;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService.Application;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.dto.request.CheckoutReq;
import com.springboot.fasearch.modules.order.dto.request.OrderCancelReq;
import com.springboot.fasearch.modules.order.dto.request.OrderStatusUpdateReq;
import com.springboot.fasearch.modules.order.dto.request.PosDraftItemReq;
import com.springboot.fasearch.modules.order.dto.request.PosDraftOrderReq;
import com.springboot.fasearch.modules.order.dto.request.ShippingFeeCalcReq;
import com.springboot.fasearch.modules.order.dto.response.OrderCustomerRes;
import com.springboot.fasearch.modules.order.dto.response.OrderDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderItemRes;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.order.dto.response.PosCustomerRes;
import com.springboot.fasearch.modules.order.dto.response.ShippingFeeRes;
import com.springboot.fasearch.modules.order.entity.Cart;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.entity.CheckoutIdempotency;
import com.springboot.fasearch.modules.order.entity.CheckoutIdempotencyId;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.entity.FulfillmentStop;
import com.springboot.fasearch.modules.order.entity.CheckoutPaymentMode;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.order.entity.OrderDetailId;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.order.repository.CheckoutIdempotencyRepository;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.repository.OrderSpecifications;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.service.impl.CancelledOrderStripeExpiry;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.service.OrderPaymentRules;
import com.springboot.fasearch.modules.order.dto.response.OrderStatusEventRes;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.modules.returns.ReturnService;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.PageResponse;
import com.springboot.fasearch.shared.PageableSortSanitizer;

import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderServiceImpl implements OrderService {

    // The catalog has no SKU weights. Keep this estimate aligned with customer-commerce.ts.
    static final int DEFAULT_WEIGHT_PER_ITEM_GRAM = 300;
    private static final Set<String> ALLOWED_ORDER_SORTS = Set.of("id", "orderDate", "orderCode", "status");
    private static final Set<String> DEMO_ORDER_SORTS = Set.of("id", "orderDate");
    private static final Sort DEFAULT_ORDER_SORT = Sort.by(Sort.Direction.DESC, "orderDate");

    /** Server-side parcel weight: the single source for quotes and orders. */
    public static long weightGram(long itemCount) {
        return Math.max(1, itemCount) * DEFAULT_WEIGHT_PER_ITEM_GRAM;
    }
    private static final int POS_CUSTOMER_LOOKUPS_PER_HOUR = 120;

    private final OrderRepository orderRepository;
    private final InvoiceRepository invoiceRepository;
    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final InventoryRepository inventoryRepository;
    private final ProductVariantRepository productVariantRepository;
    private final CheckoutBenefitService checkoutBenefitService;
    private final com.springboot.fasearch.modules.order.service.interfaces.ShippingService shippingService;
    private final LoyaltyService loyaltyService;
    private final CheckoutIdempotencyRepository checkoutIdempotencyRepository;
    private final CancelledOrderStripeExpiry cancelledOrderStripeExpiry;
    private final OrderItemHistoryBuilder orderItemHistoryBuilder;
    private final org.springframework.context.ApplicationEventPublisher notificationEvents;
    private final com.springboot.fasearch.modules.sale.service.SalePricingService salePricing;
    private final PaymentAttemptRepository paymentAttemptRepository;
    private final ReturnService returnService;
    private final OrderStatusHistory statusHistory;
    private final InMemoryRateLimiter rateLimiter;

    private Customer getCurrentCustomer() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }
        String username = auth.getName();
        return userRepository.findByAccount_Username(username)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
    }

    private boolean isCustomer(Authentication auth) {
        return auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_" + RoleType.CUSTOMER.name()));
    }

    private String getCustomerFullName(Customer customer) {
        if (customer == null) {
            return null;
        }
        String first = customer.getFirstName() != null ? customer.getFirstName() : "";
        String last = customer.getLastName() != null ? customer.getLastName() : "";
        return (first + " " + last).trim();
    }

    private String generateOrderCode() {
        String todayStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String prefix = "DH-" + todayStr + "-";
        long count = orderRepository.countByOrderCodeStartingWith(prefix);
        int seq = (int) count + 1;
        String orderCode = String.format("%s%03d", prefix, seq);
        while (orderRepository.existsByOrderCode(orderCode)) {
            seq++;
            orderCode = String.format("%s%03d", prefix, seq);
        }
        return orderCode;
    }

    private String generatePosOrderCode() {
        String todayStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String prefix = "POS-" + todayStr + "-";
        long count = orderRepository.countByOrderCodeStartingWith(prefix);
        int seq = (int) count + 1;
        String orderCode = String.format("%s%03d", prefix, seq);
        while (orderRepository.existsByOrderCode(orderCode)) {
            seq++;
            orderCode = String.format("%s%03d", prefix, seq);
        }
        return orderCode;
    }

    private OrderDetailRes mapToOrderDetailRes(Order order) {
        // Names come from the native history snapshot, never from variant/product proxies:
        // a legacy soft-deleted SKU must not break an old order document.
        List<OrderItemRes> items = orderItemHistoryBuilder.build(order.getDetails());
        BigDecimal calculatedSubTotal = BigDecimal.ZERO;
        if (order.isSourcingOrder() && items.isEmpty()) {
            BigDecimal total = orderTotalAmount(order);
            items.add(OrderItemRes.builder()
                    .skuId(null)
                    .productId(null)
                    .productName(order.getSourcingItemName() != null ? order.getSourcingItemName() : "Sản phẩm tìm hộ")
                    .color(order.getSourcingChosenColor())
                    .size(order.getSourcingChosenSize())
                    .imageUrl(order.getSourcingItemImage())
                    .quantity(1)
                    .unitPrice(total)
                    .totalPrice(total)
                    .tierDiscountAmount(BigDecimal.ZERO)
                    .discountAmount(BigDecimal.ZERO)
                    .pointsDiscountAmount(BigDecimal.ZERO)
                    .build());
            calculatedSubTotal = total;
        } else {
            for (OrderDetail detail : order.getDetails()) {
                BigDecimal unitPrice = detail.getUnitPrice() == null ? BigDecimal.ZERO : detail.getUnitPrice();
                int quantity = detail.getQuantity() == null ? 0 : detail.getQuantity();
                calculatedSubTotal = calculatedSubTotal.add(unitPrice.multiply(BigDecimal.valueOf(quantity)));
            }
        }

        OrderCustomerRes customerRes = null;
        if (order.getCustomer() != null) {
            customerRes = OrderCustomerRes.builder()
                    .customerId(order.getCustomer().getId())
                    .fullName(getCustomerFullName(order.getCustomer()))
                    .phoneNumber(order.getCustomer().getPhoneNumber())
                    .build();
        }

        return OrderDetailRes.builder()
                .orderId(order.getId())
                .orderCode(order.getOrderCode())
                .status(order.getStatus())
                .customer(customerRes)
                .deliveryAddress(order.getDeliveryAddress())
                .deliveryLatitude(order.getDeliveryLatitude()).deliveryLongitude(order.getDeliveryLongitude())
                .distanceKm(order.getDistanceKm()).shippingMethod(order.getShippingMethod())
                .note(SecurityUtils.hasPermission(Permission.ORDER_VIEW) ? order.getNote() : customerNote(order))
                .statusHistory(statusEvents(order))
                .items(items)
                .subTotal(calculatedSubTotal)
                .discountAmount(order.getDiscountAmount())
                .redeemedPoints(order.getRedeemedPoints())
                .tierName(order.getTierName())
                .tierDiscountPercent(order.getTierDiscountPercent())
                .tierDiscount(order.getTierDiscount())
                .tierShippingDiscount(order.getTierShippingDiscount())
                .pointsDiscount(order.getPointsDiscount())
                .loyaltyPolicyId(order.getLoyaltyPolicyId())
                .loyaltyPolicyVersion(order.getLoyaltyPolicyVersion())
                .redeemCurrencyPerPointSnapshot(order.getRedeemCurrencyPerPointSnapshot())
                .earnedPoints(order.getEarnedPoints())
                .voucherId(order.getVoucherId())
                .voucherCode(order.getVoucherCode())
                .voucherCampaignName(order.getVoucherCampaignName())
                .voucherCampaignVersion(order.getVoucherCampaignVersion())
                .shippingFee(order.getShippingFee())
                .totalAmount(orderTotalAmount(order))
                .vatAmount(com.springboot.fasearch.common.util.VatMath.includedIn(orderTotalAmount(order)))
                .checkoutPaymentMode(order.getCheckoutPaymentMode())
                .createdAt(order.getOrderDate())
                .sourcingRequestId(order.getSourcingRequestId())
                .sourcingQuoteId(order.getSourcingQuoteId())
                .depositPaidAmount(order.isSourcingOrder() ? order.getDepositPaidAmount() : null)
                .remainingCodAmount(order.isSourcingOrder() ? order.getRemainingCodAmount() : null)
                .build();
    }

    /** Customers get the process notes in the legacy "[STATUS]: text" shape; staff read the structured history instead. */
    private String customerNote(Order order) {
        if (order.getId() == null) return order.getNote();
        StringBuilder note = new StringBuilder(order.getNote() == null ? "" : order.getNote());
        for (OrderStatusEventRes event : statusHistory.list(order.getId())) {
            if (event.note() == null) continue;
            String text = event.note().replaceAll("[|\\]\\[]", " ").trim();
            if (text.isEmpty()) continue;
            if (note.length() > 0) note.append(" | ");
            note.append(event.status() == OrderStatus.CANCELLED ? "[HỦY ĐƠN - KHÁCH HÀNG]: " : "[" + event.status() + "]: ").append(text);
        }
        return note.length() == 0 ? null : note.toString();
    }

    private List<OrderStatusEventRes> statusEvents(Order order) {
        if (order.getId() == null || !SecurityUtils.hasPermission(Permission.ORDER_VIEW)) return List.of();
        boolean demo = SecurityUtils.isDemoAccount();
        return statusHistory.list(order.getId()).stream()
                .map(e -> demo ? new OrderStatusEventRes(e.id(), e.status(), e.at(), null, null) : e).toList();
    }

    private void fillPaidPayment(Order order, OrderDetailRes res) {
        if (order == null || res == null) {
            return;
        }
        Invoice invoice = invoiceRepository.findByOrderId(order.getId()).orElse(null);
        if (invoice != null && (invoice.getStatus() == PaymentStatus.PAID || invoice.getStatus() == PaymentStatus.REFUNDED
                || (order.isSourcingOrder() && invoice.getTotalActualPaid() != null && invoice.getTotalActualPaid().signum() > 0))) {
            res.setPaymentStatus(invoice.getStatus());
            res.setPaymentMethod(invoice.getPaymentMethodCode());
            res.setPaidAmount(invoice.getTotalActualPaid());
            var refunds = invoiceRepository.refundedByOrderIds(List.of(order.getId()));
            res.setRefundedAmount(refunds.isEmpty() ? BigDecimal.ZERO : (BigDecimal) refunds.getFirst()[1]);
        }
        if (SecurityUtils.hasPermission(Permission.ORDER_VIEW)) {
            res.setFulfillmentStop(order.getFulfillmentStop());
            if (order.getFulfillmentStop() != null && SecurityUtils.hasPermission(Permission.RETURN_VIEW)) {
                res.setFulfillmentRefundId(returnService.findFulfillmentRefundId(order.getId()));
            }
            boolean validSettlement = OrderPaymentRules.hasValidSettlement(order, invoice);
            boolean requiresPrepayment = requiresPrepayment(order);
            boolean hasAttempts = invoice == null && !order.isPos() && paymentAttemptRepository.existsByOrder_Id(order.getId());
            var status = order.getStatus();
            boolean shipping = status == OrderStatus.SHIPPING;
            boolean hasPaidInvoice = invoice != null && (invoice.getStatus() == PaymentStatus.PAID
                    || (order.isSourcingOrder() && invoice.getTotalActualPaid() != null && invoice.getTotalActualPaid().signum() > 0));
            boolean fullPaidInvoice = invoice != null && invoice.getStatus() == PaymentStatus.PAID;
            boolean beforeShipping = isBeforeShipping(status);
            boolean writable = !SecurityUtils.isDemoAccount();
            FulfillmentStop stop = null;
            if (writable && !order.isPos() && SecurityUtils.hasPermission(Permission.ORDER_CANCEL)) {
                if (shipping) stop = FulfillmentStop.FAILED_DELIVERY;
                else if (beforeShipping && hasPaidInvoice) stop = FulfillmentStop.PAID_CANCELLATION;
            }
            res.setAdminActions(new OrderDetailRes.AdminActions(
                    writable && shipping && !fullPaidInvoice && order.getTotalAmount() != null
                            && order.getTotalAmount().signum() >= 0 && OrderPaymentRules.acceptsCod(order, hasAttempts)
                            && SecurityUtils.hasPermission(Permission.ORDER_COLLECT_CASH),
                    writable && shipping && validSettlement && SecurityUtils.hasPermission(Permission.ORDER_UPDATE_STATUS),
                    writable && (!requiresPrepayment || validSettlement) && SecurityUtils.hasPermission(Permission.ORDER_UPDATE_STATUS),
                    writable && OrderPaymentRules.canReconcile(order, invoice, hasAttempts)
                            && SecurityUtils.hasPermission(Permission.ORDER_COLLECT_CASH),
                    writable && !order.isPos() && beforeShipping && !hasPaidInvoice && SecurityUtils.hasPermission(Permission.ORDER_CANCEL),
                    stop));
        }
    }

    private static boolean isBeforeShipping(OrderStatus status) {
        return status == OrderStatus.PENDING || status == OrderStatus.CONFIRMED || status == OrderStatus.PACKING;
    }

    private static boolean requiresPrepayment(Order order) {
        return order.getCheckoutPaymentMode() != null && order.getCheckoutPaymentMode() != CheckoutPaymentMode.COD;
    }

    private static CheckoutPaymentMode checkoutPaymentMode(String method) {
        if (method == null || method.isBlank()) return CheckoutPaymentMode.COD;
        try {
            return CheckoutPaymentMode.valueOf(method.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Phương thức thanh toán không được hỗ trợ.");
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public OrderRes checkout(CheckoutReq req) {
        CheckoutPaymentMode paymentMode = checkoutPaymentMode(req.getPaymentMethod());
        CartSelection.validateRaw(req.getSelectedSkuIds());
        Customer customer = getCurrentCustomer();

        Cart cart = cartRepository.findByCustomerIdForUpdate(customer.getId())
                .orElseThrow(() -> new AppException(ErrorCode.CART_EMPTY));
        String checkoutKey = req.getCheckoutKey() == null ? null : req.getCheckoutKey().strip();
        int redeemedPoints = LoyaltyService.parsePoints(req.getRedeemedPoints());
        if (checkoutKey != null && (checkoutKey.isBlank() || checkoutKey.length() > 100)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "checkoutKey phải có từ 1 đến 100 ký tự.");
        }
        if (((req.getVoucherCode() != null && !req.getVoucherCode().isBlank()) || redeemedPoints > 0) && checkoutKey == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cần checkoutKey cho ưu đãi khi thanh toán.");
        }
        String payloadHash = checkoutKey == null ? null : checkoutPayloadHash(req);
        if (checkoutKey != null) {
            CheckoutIdempotency prior = checkoutIdempotencyRepository.findById(
                    new CheckoutIdempotencyId(customer.getId(), checkoutKey)).orElse(null);
            if (prior != null) {
                if (!prior.getPayloadHash().equals(payloadHash)) throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
                Order replay = orderRepository.findById(prior.getOrderId())
                        .orElseThrow(() -> new AppException(ErrorCode.INTERNAL_SERVER_ERROR));
                return toOrderRes(replay, true);
            }
        }

        List<CartItem> cartItems = CartSelection.selectPurchasable(productVariantRepository,
                cartItemRepository.findById_CartId(cart.getId()), req.getSelectedSkuIds());
        if (cartItems.isEmpty()) {
            throw new AppException(ErrorCode.CART_EMPTY);
        }

        var province = VietnamShippingAreas.requireProvince(req.getProvince());
        String canonicalWard = province.requireWard(req.getWard());
        String deliveryAddress = StringUtils.hasText(req.getDeliveryAddress())
                ? req.getDeliveryAddress().strip()
                : customer.getAddress();
        province.requireMatchingAddress(deliveryAddress, canonicalWard);
        long weight = weightGram(cartItems.stream().mapToLong(CartItem::getQuantity).sum());
        ShippingFeeRes deliveryQuote = quoteDelivery(province, canonicalWard, weight, req.getDeliveryLatitude(), req.getDeliveryLongitude());

        // 2. Định dạng ghi chú (bổ sung tên/SĐT người nhận nếu có)
        StringBuilder noteBuilder = new StringBuilder();
        boolean hasCustomReceiver = (req.getReceiverName() != null && !req.getReceiverName().isBlank())
                || (req.getReceiverPhone() != null && !req.getReceiverPhone().isBlank());
        if (hasCustomReceiver) {
            String defaultCustomerName = getCustomerFullName(customer);
            String receiverName = (req.getReceiverName() != null && !req.getReceiverName().isBlank())
                    ? req.getReceiverName().trim()
                    : defaultCustomerName;
            String receiverPhone = (req.getReceiverPhone() != null && !req.getReceiverPhone().isBlank())
                    ? req.getReceiverPhone().trim()
                    : customer.getPhoneNumber();
            noteBuilder.append(String.format("[Người nhận: %s - %s] ", receiverName, receiverPhone));
        }
        if (req.getNote() != null && !req.getNote().isBlank()) {
            noteBuilder.append(req.getNote().trim());
        }
        String finalNote = noteBuilder.length() > 0 ? noteBuilder.toString() : null;

        // 3. Khóa tồn kho (Reserved stock - FR-40) và tính toán tiền hàng
        BigDecimal subTotal = BigDecimal.ZERO;
        List<OrderDetail> orderDetails = new ArrayList<>();

        var sales = salePricing.resolveCart(cartItems);
        for (CartItem item : cartItems) {
            ProductVariant variant = item.getVariant();
            BigDecimal additionalPrice = variant.getAdditionalPrice() == null
                    ? BigDecimal.ZERO : variant.getAdditionalPrice();
            var sale = sales.get(variant.getProduct().getId());
            BigDecimal unitPrice = (sale == null ? variant.getProduct().getPrice() : sale.salePrice()).add(additionalPrice);
            subTotal = subTotal.add(unitPrice.multiply(BigDecimal.valueOf(item.getQuantity())));
            orderDetails.add(OrderDetail.builder().id(new OrderDetailId(null, variant.getId()))
                    .variant(variant).quantity(item.getQuantity()).unitPrice(unitPrice)
                    .saleItemId(sale == null ? null : sale.itemId()).build());
        }

        // 4. Revalidate quote and hold voucher quota in this order transaction.
        Application benefit = checkoutBenefitService.prepareCheckout(orderDetails, customer.getId(), req.getVoucherCode(),
                redeemedPoints, req.getQuoteFingerprint(), req.getExpectedMerchandiseAmountDue());
        for (OrderDetail detail : orderDetails) {
            detail.setDiscountAmount(benefit.discountBySku().getOrDefault(
                    detail.getVariant().getId(), BigDecimal.ZERO.setScale(2)));
            detail.setPointsDiscountAmount(benefit.loyaltyQuote().pointsDiscountBySku().getOrDefault(
                    detail.getVariant().getId(), BigDecimal.ZERO.setScale(2)));
        }
        boolean voucherFreeShipping = benefit.campaign() != null && "FREE_SHIP".equals(benefit.campaign().getDiscountType());
        BigDecimal tierShippingDiscount = benefit.tierBenefit().freeShipping() ? deliveryQuote.getShippingFee() : BigDecimal.ZERO;
        BigDecimal shippingFee = voucherFreeShipping ? BigDecimal.ZERO : deliveryQuote.getShippingFee().subtract(tierShippingDiscount);
        if (req.getShippingFee() != null && req.getShippingFee().compareTo(shippingFee) != 0) {
            throw new AppException(ErrorCode.QUOTE_CHANGED, "Phí vận chuyển đã thay đổi. Hãy yêu cầu báo giá mới.");
        }
        // Lock voucher/customer before sorted SKU rows to keep checkout and release lock order consistent.
        for (CartItem item : cartItems) {
            Inventory inventory = inventoryRepository.findByVariantIdForUpdate(item.getVariant().getId())
                    .orElseThrow(() -> new AppException(ErrorCode.INSUFFICIENT_STOCK));
            if (inventory.getAvailableStock() < item.getQuantity()) throw new AppException(ErrorCode.INSUFFICIENT_STOCK);
            inventory.setAvailableStock(inventory.getAvailableStock() - item.getQuantity());
            inventory.setReservedStock(inventory.getReservedStock() + item.getQuantity());
            inventoryRepository.save(inventory);
        }
        // Limited sale units are taken last (after voucher and SKU locks, like cancellation restores them);
        // a lost race aborts the whole order so the buyer re-quotes at the current price.
        salePricing.claimPricedLines(orderDetails);
        BigDecimal discountAmount = benefit.discount();
        BigDecimal totalAmount = subTotal.subtract(benefit.tierBenefit().discount()).subtract(discountAmount).subtract(benefit.loyaltyQuote().pointsDiscount())
                .add(shippingFee).setScale(2, java.math.RoundingMode.HALF_UP);

        if (totalAmount.signum() == 0 && paymentMode != CheckoutPaymentMode.COD) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chọn COD để ghi nhận đơn không phải thu.");
        }

        // 5. Khởi tạo và lưu Order
        String orderCode = generateOrderCode();
        Order order = Order.builder()
                .orderCode(orderCode)
                .customer(customer)
                .employee(null) // Đơn online do khách tự đặt
                .checkoutPaymentMode(paymentMode)
                .status(OrderStatus.PENDING)
                .deliveryAddress(deliveryAddress)
                .shippingFee(shippingFee)
                .discountAmount(discountAmount)
                .totalAmount(totalAmount)
                .note(finalNote)
                .build();
        order.setDeliveryLatitude(req.getDeliveryLatitude());
        order.setDeliveryLongitude(req.getDeliveryLongitude());
        order.setDistanceKm(deliveryQuote.getDistanceKm());
        order.setShippingMethod(deliveryQuote.getMethod());
        checkoutBenefitService.applySnapshot(order, benefit);

        for (OrderDetail detail : orderDetails) {
            detail.setOrder(order);
        }
        order.setDetails(orderDetails);
        CheckoutBenefitService.applyTierSnapshot(order, benefit.tierBenefit(), tierShippingDiscount);

        Order savedOrder = orderRepository.save(order);
        statusHistory.record(savedOrder.getId(), OrderStatus.PENDING, SecurityUtils.getCurrentUsername().orElse(null), null);
        notificationEvents.publishEvent(new com.springboot.fasearch.modules.notification.NotificationEvents.OrderChanged(savedOrder.getId(), savedOrder.getStatus().name()));
        checkoutBenefitService.recordHold(savedOrder.getId(), benefit);
        if (checkoutKey != null) checkoutIdempotencyRepository.save(CheckoutIdempotency.builder()
                .id(new CheckoutIdempotencyId(customer.getId(), checkoutKey)).payloadHash(payloadHash)
                .orderId(savedOrder.getId()).createdAt(java.time.LocalDateTime.now()).build());

        // 6. Remove only the purchased snapshot; cart row lock serializes concurrent cart changes.
        for (CartItem item : cartItems) {
            cartItemRepository.deleteSnapshotLine(cart.getId(), item.getVariant().getId(), item.getQuantity());
        }
        int remainingItems = cartItemRepository.findById_CartId(cart.getId()).stream()
                .mapToInt(CartItem::getQuantity).sum();
        cart.setTotalItems(remainingItems);
        cartRepository.save(cart);

        return toOrderRes(savedOrder, false);
    }

    private BigDecimal orderTotalAmount(Order order) {
        if (order.getTotalAmount() == null) {
            log.warn("Order totalAmount is null, returning ZERO for orderId={}", order.getId());
            return BigDecimal.ZERO;
        }
        return order.getTotalAmount();
    }

    private BigDecimal orderSubTotal(Order order) {
        if (order.getTotalAmount() == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal shipping = order.getShippingFee() == null ? BigDecimal.ZERO : order.getShippingFee();
        BigDecimal discount = order.getDiscountAmount() == null ? BigDecimal.ZERO : order.getDiscountAmount();
        BigDecimal points = order.getPointsDiscount() == null ? BigDecimal.ZERO : order.getPointsDiscount();
        BigDecimal tier = order.getTierDiscount() == null ? BigDecimal.ZERO : order.getTierDiscount();
        return order.getTotalAmount().subtract(shipping).add(discount).add(points).add(tier);
    }

    private OrderRes toOrderRes(Order order, boolean replayed) {
        BigDecimal shipping = order.getShippingFee() == null ? BigDecimal.ZERO : order.getShippingFee();
        BigDecimal discount = order.getDiscountAmount() == null ? BigDecimal.ZERO : order.getDiscountAmount();
        return OrderRes.builder().orderId(order.getId()).orderCode(order.getOrderCode()).status(order.getStatus())
                .customerName(getCustomerFullName(order.getCustomer()))
                .customerPhone(order.getCustomer() == null ? null : order.getCustomer().getPhoneNumber())
                .deliveryAddress(order.getDeliveryAddress())
                .deliveryLatitude(order.getDeliveryLatitude()).deliveryLongitude(order.getDeliveryLongitude())
                .distanceKm(order.getDistanceKm()).shippingMethod(order.getShippingMethod())
                .subTotal(orderSubTotal(order))
                .discountAmount(discount).redeemedPoints(order.getRedeemedPoints())
                .tierName(order.getTierName())
                .tierDiscountPercent(order.getTierDiscountPercent())
                .tierDiscount(order.getTierDiscount())
                .tierShippingDiscount(order.getTierShippingDiscount())
                .pointsDiscount(order.getPointsDiscount()).loyaltyPolicyId(order.getLoyaltyPolicyId())
                .loyaltyPolicyVersion(order.getLoyaltyPolicyVersion())
                .redeemCurrencyPerPointSnapshot(order.getRedeemCurrencyPerPointSnapshot())
                .earnedPoints(order.getEarnedPoints()).voucherId(order.getVoucherId()).voucherCode(order.getVoucherCode())
                .voucherCampaignName(order.getVoucherCampaignName())
                .voucherCampaignVersion(order.getVoucherCampaignVersion()).shippingFee(shipping)
                .totalAmount(orderTotalAmount(order))
                .vatAmount(com.springboot.fasearch.common.util.VatMath.includedIn(orderTotalAmount(order))).checkoutPaymentMode(order.getCheckoutPaymentMode())
                .createdAt(order.getOrderDate()).replayed(replayed).build();
    }

    private String checkoutPayloadHash(CheckoutReq request) {
        String[] fields = {
                clean(request.getDeliveryAddress()), clean(request.getReceiverName()), clean(request.getReceiverPhone()),
                request.getVoucherCode() == null ? "" : request.getVoucherCode().strip().toUpperCase(Locale.ROOT),
                clean(request.getQuoteFingerprint()), moneyText(request.getExpectedMerchandiseAmountDue()),
                moneyText(request.getRedeemedPoints()), clean(request.getPaymentMethod()),
                moneyText(request.getShippingFee()), clean(request.getNote()),
                String.valueOf(request.getDeliveryLatitude()), String.valueOf(request.getDeliveryLongitude()),
                CartSelection.canonical(request.getSelectedSkuIds()), clean(request.getProvince()), clean(request.getWard())
        };
        return payloadHash("checkout-v2", fields);
    }

    private static String payloadHash(String purpose, String... fields) {
        StringBuilder canonical = new StringBuilder(purpose).append('|');
        for (String field : fields) canonical.append(field.length()).append(':').append(field);
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(canonical.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    private static String clean(String value) { return value == null ? "" : value.strip(); }
    private static String moneyText(BigDecimal value) {
        return value == null ? "" : value.stripTrailingZeros().toPlainString();
    }

    /** A customer only ever sees their own orders; the customer filter is honoured for staff only. */
    public static Long scopedCustomerId(boolean customerRole, Long currentCustomerId, Long requestedCustomerId) {
        return customerRole ? currentCustomerId : requestedCustomerId;
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<OrderRes> getOrders(
            Pageable pageable,
            OrderStatus status,
            String orderCode,
            String customerPhone,
            LocalDate startDate,
            LocalDate endDate,
            String keyword,
            Long requestedCustomerId) {

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        boolean isCust = isCustomer(auth);
        Customer currentCustomer = isCust
                ? userRepository.findByAccount_Username(auth.getName())
                        .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND))
                : null;

        Long customerId = scopedCustomerId(isCust, currentCustomer == null ? null : currentCustomer.getId(),
                requestedCustomerId);
        Specification<Order> spec = OrderSpecifications.list(customerId, status, orderCode, customerPhone,
                startDate, endDate, keyword);

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_ORDER_SORTS, DEMO_ORDER_SORTS, DEFAULT_ORDER_SORT);
        Page<Order> page = orderRepository.findAll(spec, safePageable);

        // ONE batched invoice lookup for the page (no N+1). Additive only: payment fields stay null when no PAID invoice.
        java.util.Map<Long, Invoice> paidByOrder = new java.util.HashMap<>();
        if (!page.getContent().isEmpty()) {
            java.util.List<Long> orderIds = page.getContent().stream().map(Order::getId).toList();
            for (Invoice invoice : invoiceRepository.findByOrderIds(orderIds)) {
                if ((invoice.getStatus() == PaymentStatus.PAID || invoice.getStatus() == PaymentStatus.REFUNDED) && invoice.getOrder() != null) {
                    paidByOrder.put(invoice.getOrder().getId(), invoice);
                }
            }
        }

        List<OrderRes> content = page.getContent().stream().map(order -> {
            BigDecimal subTotal = orderSubTotal(order);
            Invoice paid = paidByOrder.get(order.getId());

            OrderRes res = OrderRes.builder()
                    .orderId(order.getId())
                    .orderCode(order.getOrderCode())
                    .status(order.getStatus())
                    .customerName(getCustomerFullName(order.getCustomer()))
                    .customerPhone(order.getCustomer() != null ? order.getCustomer().getPhoneNumber() : null)
                    .deliveryAddress(order.getDeliveryAddress())
                .deliveryLatitude(order.getDeliveryLatitude()).deliveryLongitude(order.getDeliveryLongitude())
                .distanceKm(order.getDistanceKm()).shippingMethod(order.getShippingMethod())
                    .subTotal(subTotal)
                    .discountAmount(order.getDiscountAmount())
                    .redeemedPoints(order.getRedeemedPoints())
                    .tierName(order.getTierName())
                    .tierDiscountPercent(order.getTierDiscountPercent())
                    .tierDiscount(order.getTierDiscount())
                    .tierShippingDiscount(order.getTierShippingDiscount())
                    .pointsDiscount(order.getPointsDiscount())
                    .loyaltyPolicyId(order.getLoyaltyPolicyId())
                    .loyaltyPolicyVersion(order.getLoyaltyPolicyVersion())
                    .redeemCurrencyPerPointSnapshot(order.getRedeemCurrencyPerPointSnapshot())
                    .earnedPoints(order.getEarnedPoints())
                    .voucherId(order.getVoucherId())
                    .voucherCode(order.getVoucherCode())
                    .voucherCampaignName(order.getVoucherCampaignName())
                    .voucherCampaignVersion(order.getVoucherCampaignVersion())
                    .shippingFee(order.getShippingFee())
                    .totalAmount(orderTotalAmount(order))
                .vatAmount(com.springboot.fasearch.common.util.VatMath.includedIn(orderTotalAmount(order)))
                    .paymentStatus(paid == null ? null : paid.getStatus())
                    .paymentMethod(paid == null ? null : paid.getPaymentMethodCode())
                    .checkoutPaymentMode(order.getCheckoutPaymentMode())
                    .createdAt(order.getOrderDate())
                    .sourcingRequestId(order.getSourcingRequestId())
                    .sourcingQuoteId(order.getSourcingQuoteId())
                    .depositPaidAmount(order.isSourcingOrder() ? order.getDepositPaidAmount() : null)
                    .remainingCodAmount(order.isSourcingOrder() ? order.getRemainingCodAmount() : null)
                    .build();
            DemoPiiMasker.maskOrder(res, orderOwnerUsername(order));
            return res;
        }).toList();

        return PageResponse.<OrderRes>builder()
                .content(content)
                .pageNumber(page.getNumber())
                .pageSize(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .isLast(page.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public OrderDetailRes getOrderById(Long id) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        Order order = orderRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        // Kiểm tra quyền riêng tư dữ liệu: Khách hàng chỉ xem được đơn của mình
        if (isCustomer(auth)) {
            Customer currentCustomer = userRepository.findByAccount_Username(auth.getName())
                    .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
            if (order.getCustomer() == null || !order.getCustomer().getId().equals(currentCustomer.getId())) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }
        }

        OrderDetailRes res = mapToOrderDetailRes(order);
        fillPaidPayment(order, res);
        DemoPiiMasker.maskOrderDetail(res, orderOwnerUsername(order));
        return res;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public OrderDetailRes updateOrderStatus(Long id, OrderStatusUpdateReq req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        Order order = orderRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        OrderStatus currentStatus = order.getStatus();
        OrderStatus targetStatus = req.getStatus();

        // 1. Kiểm tra trạng thái đóng & trạng thái tạm lưu POS
        if (order.isPos() || currentStatus == OrderStatus.DRAFT) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Đơn hàng đang ở trạng thái tạm lưu (DRAFT). Vui lòng thực hiện thanh toán tại quầy POS để hoàn tất.");
        }
        if (currentStatus == OrderStatus.CANCELLED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã bị hủy, không thể thay đổi trạng thái");
        }
        if (currentStatus == OrderStatus.COMPLETED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã hoàn tất, không thể thay đổi trạng thái");
        }
        if (currentStatus == OrderStatus.RETURNED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã được trả lại, không thể thay đổi trạng thái");
        }

        // 2. Kiểm tra tính tuần tự: PENDING -> CONFIRMED -> PACKING -> SHIPPING -> COMPLETED
        boolean isValidTransition = switch (currentStatus) {
            case PENDING -> targetStatus == OrderStatus.CONFIRMED;
            case CONFIRMED -> targetStatus == OrderStatus.PACKING;
            case PACKING -> targetStatus == OrderStatus.SHIPPING;
            case SHIPPING -> targetStatus == OrderStatus.COMPLETED;
            default -> false;
        };

        if (!isValidTransition) {
            throw new AppException(ErrorCode.INVALID_REQUEST, String.format(
                    "Không thể chuyển trạng thái từ %s sang %s. Thứ tự tuần tự là: PENDING -> CONFIRMED -> PACKING -> SHIPPING -> COMPLETED",
                    currentStatus, targetStatus));
        }

        // 3. Gán nhân viên xử lý
        String username = auth.getName();
        employeeRepository.findByAccount_Username(username).ifPresent(order::setEmployee);

        if (targetStatus == OrderStatus.COMPLETED || (targetStatus == OrderStatus.SHIPPING && requiresPrepayment(order))) {
            Invoice invoice = invoiceRepository.findByOrderId(id).orElse(null);
            if (!OrderPaymentRules.hasValidSettlement(order, invoice)) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn cần có hóa đơn thanh toán hợp lệ.");
            }
            checkoutBenefitService.requireConsumed(id);
            loyaltyService.requireConsumed(order);
        }

        if (targetStatus == OrderStatus.COMPLETED) {
            releaseReservation(order, true);
        }

        order.setStatus(targetStatus);
        Order savedOrder = orderRepository.save(order);
        statusHistory.record(savedOrder.getId(), targetStatus, username, req.getNote());
        notificationEvents.publishEvent(new com.springboot.fasearch.modules.notification.NotificationEvents.OrderChanged(savedOrder.getId(), targetStatus.name()));

        OrderDetailRes detailRes = mapToOrderDetailRes(savedOrder);
        fillPaidPayment(savedOrder, detailRes);
        return detailRes;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public OrderDetailRes cancelOrder(Long id, OrderCancelReq req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        Order order = orderRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        return cancelLockedOrder(order, req, auth);
    }

    private OrderDetailRes cancelLockedOrder(Order order, OrderCancelReq req, Authentication auth) {
        Long id = order.getId();
        OrderStatus currentStatus = order.getStatus();

        // 1. Kiểm tra trạng thái đóng
        if (currentStatus == OrderStatus.CANCELLED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã được hủy trước đó");
        }
        if (currentStatus == OrderStatus.COMPLETED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã hoàn tất, không thể hủy (chỉ có thể thực hiện đổi trả)");
        }
        if (currentStatus == OrderStatus.RETURNED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã hoàn trả, không thể hủy");
        }
        Invoice invoice = invoiceRepository.findByOrderId(id).orElse(null);
        boolean paid = invoice != null && (invoice.getStatus() == PaymentStatus.PAID
                || (order.isSourcingOrder() && invoice.getTotalActualPaid() != null && invoice.getTotalActualPaid().signum() > 0));
        FulfillmentStop expected = currentStatus == OrderStatus.SHIPPING ? FulfillmentStop.FAILED_DELIVERY
                : paid ? FulfillmentStop.PAID_CANCELLATION : null;
        if (req.getOutcome() != expected || (expected != null && (order.isPos() || isCustomer(auth)
                || currentStatus == OrderStatus.DRAFT
                || (expected == FulfillmentStop.FAILED_DELIVERY && !req.isStockRecovered())))) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Trạng thái đơn đã thay đổi hoặc chưa xác nhận thu hồi hàng.");
        }

        // 3. Phân quyền và điều kiện hủy theo vai trò
        boolean isCust = isCustomer(auth);
        String cancelActor;

        if (isCust) {
            Customer currentCustomer = userRepository.findByAccount_Username(auth.getName())
                    .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));

            if (order.getCustomer() == null || !order.getCustomer().getId().equals(currentCustomer.getId())) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }

            // Khách hàng chỉ được tự hủy khi đơn ở trạng thái PENDING hoặc CONFIRMED
            if (currentStatus != OrderStatus.PENDING && currentStatus != OrderStatus.CONFIRMED) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                        "Đơn hàng đang trong quá trình chuẩn bị hoặc giao hàng, khách hàng không thể tự hủy. Vui lòng liên hệ nhân viên để được hỗ trợ.");
            }

            cancelActor = auth.getName();
        } else {
            // ADMIN hoặc STAFF hủy đơn
            String username = auth.getName();
            employeeRepository.findByAccount_Username(username).ifPresent(order::setEmployee);
            cancelActor = username;
        }

        // Release financial holds before locking sorted SKU rows; all transitions use benefit/customer/SKU order.
        checkoutBenefitService.release(order.getId());
        loyaltyService.releaseOrderHold(order.getId());

        if (currentStatus != OrderStatus.DRAFT) {
            releaseReservation(order, false);
        }
        // A POS draft never claimed its sale units (they are taken at payment), so there is nothing to give back.
        java.util.Map<Long, Integer> soldUnits = new java.util.HashMap<>();
        for (OrderDetail detail : order.getDetails()) {
            if (currentStatus != OrderStatus.DRAFT && detail.getSaleItemId() != null) soldUnits.merge(detail.getSaleItemId(), detail.getQuantity(), Integer::sum);
        }
        salePricing.restore(soldUnits);

        String reason = req.getReason() != null ? req.getReason().trim() : "Khách hàng yêu cầu hủy đơn";
        order.setCancellationReason(reason);

        // 5. Cập nhật trạng thái CANCELLED
        order.setStatus(OrderStatus.CANCELLED);
        order.setFulfillmentStop(expected);
        if (paid) {
            returnService.queueFulfillmentRefund(order, invoice, expected, reason);
        }
        Order savedOrder = orderRepository.save(order);
        statusHistory.record(savedOrder.getId(), OrderStatus.CANCELLED, cancelActor, reason);
        notificationEvents.publishEvent(new com.springboot.fasearch.modules.notification.NotificationEvents.OrderChanged(savedOrder.getId(), "CANCELLED"));

        // Expire open Stripe sessions AFTER the order transaction commits, so a Stripe failure
        // cannot roll back the cancellation and no HTTP call holds a DB transaction open.
        // VNPay has no equivalent and is left untouched. Already-settled attempts are left for REVIEW.
        final Long cancelledOrderId = savedOrder.getId();
        if (!order.isPos() && cancelledOrderStripeExpiry != null) {
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        cancelledOrderStripeExpiry.expireAfterCommit(cancelledOrderId);
                    }
                });
            } else {
                cancelledOrderStripeExpiry.expireAfterCommit(cancelledOrderId);
            }
        }

        OrderDetailRes cancelledRes = mapToOrderDetailRes(savedOrder);
        fillPaidPayment(savedOrder, cancelledRes);
        return cancelledRes;
    }

    private void releaseReservation(Order order, boolean delivered) {
        var quantities = new java.util.TreeMap<Long, Integer>();
        for (OrderDetail detail : order.getDetails()) {
            quantities.merge(detail.getVariant().getId(), detail.getQuantity(), Math::addExact);
        }
        quantities.forEach((sku, quantity) -> {
            Inventory stock = inventoryRepository.findByVariantIdForUpdate(sku)
                    .orElseThrow(() -> new AppException(ErrorCode.INVENTORY_NOT_FOUND));
            int physical = stock.getPhysicalStock();
            int reserved = stock.getReservedStock();
            int previousAvailable = stock.getAvailableStock();
            if (quantity <= 0 || reserved < quantity || physical < reserved
                    || previousAvailable != physical - reserved) {
                throw new AppException(ErrorCode.DATA_CONFLICT);
            }
            stock.setReservedStock(reserved - quantity);
            stock.setPhysicalStock(delivered ? physical - quantity : physical);
            stock.setAvailableStock(stock.getPhysicalStock() - stock.getReservedStock());
            if (previousAvailable <= 0 && stock.getAvailableStock() > 0) {
                notificationEvents.publishEvent(
                        new com.springboot.fasearch.modules.notification.NotificationEvents.StockAvailable(sku));
            }
        });
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public OrderDetailRes createPosDraftOrder(PosDraftOrderReq req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        if (req.getReplacesDraftId() != null && req.getRequestKey() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }
        String username = auth.getName();
        String phone = clean(req.getCustomerPhone());
        String note = clean(req.getNote());
        var quantities = new java.util.TreeMap<Long, Integer>();
        for (PosDraftItemReq item : req.getItems()) {
            if (quantities.putIfAbsent(item.getSkuId(), item.getQuantity()) != null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "SKU bị trùng trong nháp POS.");
            }
        }
        String key = req.getRequestKey();
        String hash = key == null ? null : payloadHash("pos-draft-v1", username, phone, note,
                String.valueOf(req.getReplacesDraftId()), quantities.toString());

        orderRepository.lockPosDraftCreation();
        if (key != null) {
            Order prior = orderRepository.findByPosDraftRequestKey(key).orElse(null);
            if (prior != null) {
                if (!hash.equals(prior.getPosDraftRequestHash())) {
                    throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
                }
                return posDetail(prior);
            }
        }
        Order replaced = req.getReplacesDraftId() == null ? null : lockOpenPosDraft(req.getReplacesDraftId());
        Employee employee = employeeRepository.findByAccount_Username(username).orElse(null);
        Customer customer = phone.isEmpty() ? null : userRepository.findByPhoneNumber(phone).orElse(null);
        if (!phone.isEmpty() && customer == null) {
            if (key != null) throw new AppException(ErrorCode.CUSTOMER_NOT_FOUND);
            note = (note.isBlank() ? "" : note + " | ") + "[SĐT khách: " + phone + "]";
        }

        List<OrderDetail> orderDetails = new ArrayList<>();
        quantities.forEach((skuId, quantity) -> {
            ProductVariant variant = productVariantRepository.findById(skuId)
                    .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));
            Inventory inventory = inventoryRepository.findByVariantId(skuId)
                    .orElseThrow(() -> new AppException(ErrorCode.INVENTORY_NOT_FOUND));
            if (inventory.getAvailableStock() < quantity) {
                throw new AppException(ErrorCode.INSUFFICIENT_STOCK,
                        String.format("SKU %s còn %d, yêu cầu %d", skuId, inventory.getAvailableStock(), quantity));
            }
            BigDecimal additionalPrice = variant.getAdditionalPrice() != null
                    ? variant.getAdditionalPrice() : BigDecimal.ZERO;
            orderDetails.add(OrderDetail.builder()
                    .id(new OrderDetailId(null, skuId))
                    .variant(variant)
                    .quantity(quantity)
                    .unitPrice(variant.getProduct().getPrice().add(additionalPrice))
                    .build());
        });

        // Giá khuyến mãi đang chạy áp dụng cho nháp; suất chỉ được trừ khi thu tiền (nháp không giữ hàng).
        salePricing.repriceLines(orderDetails);
        BigDecimal subTotal = orderDetails.stream().map(d -> d.getUnitPrice().multiply(BigDecimal.valueOf(d.getQuantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Long customerId = customer == null ? null : customer.getId();
        var tierBenefit = checkoutBenefitService.pricePosDraft(orderDetails, customerId);

        // 4. Sinh mã đơn tạm POS-YYYYMMDD-XXX
        String orderCode = generatePosOrderCode();

        // 5. Khởi tạo đơn hàng trạng thái DRAFT
        Order order = Order.builder()
                .orderCode(orderCode)
                .posDraftRequestKey(key)
                .posDraftRequestHash(hash)
                .customer(customer)
                .employee(employee)
                .status(OrderStatus.DRAFT)
                .deliveryAddress("Bán tại quầy (POS)")
                .shippingFee(BigDecimal.ZERO)
                .discountAmount(BigDecimal.ZERO)
                .totalAmount(subTotal.subtract(tierBenefit.discount()))
                .note(note)
                .build();

        for (OrderDetail detail : orderDetails) {
            detail.setOrder(order);
        }
        order.setDetails(orderDetails);
        CheckoutBenefitService.applyTierSnapshot(order, tierBenefit, BigDecimal.ZERO);

        Order savedOrder = orderRepository.save(order);
        statusHistory.record(savedOrder.getId(), OrderStatus.DRAFT, SecurityUtils.getCurrentUsername().orElse(null), null);
        if (replaced != null) {
            cancelLockedOrder(replaced, OrderCancelReq.builder()
                    .reason("Thay bằng nháp " + savedOrder.getOrderCode()).build(), auth);
        }
        return posDetail(savedOrder);
    }

    @Override
    @Transactional(readOnly = true)
    public CartQuoteResponse quotePosOrder(Long orderId, CartQuoteRequest req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) throw new AppException(ErrorCode.UNAUTHENTICATED);
        if (!SecurityUtils.hasPermission(Permission.POS_USE)) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }
        Order order = orderRepository.findById(orderId).orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        if (!order.isPos()) throw new AppException(ErrorCode.ORDER_NOT_FOUND);
        if (!order.isOpenPosDraft()) throw new AppException(ErrorCode.QUOTE_CHANGED);
        if (order.getCustomer() != null && SecurityUtils.isDemoAccount()) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }
        int redeemedPoints = LoyaltyService.parsePoints(req.getRedeemedPoints());
        return checkoutBenefitService.quotePosDraft(order, req.getVoucherCode(), redeemedPoints);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<OrderDetailRes> getPosDraftOrders(int page) {
        if (page < 0 || page > 100_000) throw new AppException(ErrorCode.INVALID_REQUEST);
        return PageResponse.from(orderRepository.findOpenPosDrafts(OrderStatus.DRAFT, Order.posDraftCutoff(),
                PageRequest.of(page, 10)).map(this::posDetail));
    }

    @Override
    @Transactional(readOnly = true)
    public OrderDetailRes getPosDraft(Long id) {
        Order order = orderRepository.findById(id).filter(Order::isOpenPosDraft)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        return posDetail(order);
    }

    @Override
    @Transactional(readOnly = true)
    public OrderDetailRes getPosReceipt(Long id) {
        Order order = orderRepository.findById(id).filter(o -> o.isPos() && o.getStatus() == OrderStatus.COMPLETED)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        Invoice invoice = invoiceRepository.findByOrderId(id).filter(i -> i.getStatus() == PaymentStatus.PAID)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        OrderDetailRes result = mapToOrderDetailRes(order);
        result.setCustomer(null);
        result.setNote(null);
        result.setStatusHistory(List.of());
        result.setDeliveryAddress(null);
        result.setPaymentStatus(invoice.getStatus());
        return result;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public OrderDetailRes cancelPosDraft(Long id, OrderCancelReq req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) throw new AppException(ErrorCode.UNAUTHENTICATED);
        if (!StringUtils.hasText(req.getReason())) throw new AppException(ErrorCode.INVALID_REQUEST);
        return cancelLockedOrder(lockOpenPosDraft(id), req, auth);
    }

    private Order lockOpenPosDraft(Long id) {
        Order order = orderRepository.findByIdForUpdate(id).filter(Order::isPos)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        if (!order.isOpenPosDraft()) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Nháp POS đã đóng hoặc hết hạn.");
        }
        return order;
    }

    @Override
    @Transactional(readOnly = true)
    public PosCustomerRes findPosCustomer(String phone) {
        if (SecurityUtils.isDemoAccount()) throw new AppException(ErrorCode.DEMO_READ_ONLY);
        if (phone == null || !phone.matches("(?:[0-9]{9,11}|\\+84[0-9]{9})")) throw new AppException(ErrorCode.INVALID_REQUEST);
        String username = SecurityUtils.getCurrentUsername()
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        rateLimiter.check("pos-customer:" + username, POS_CUSTOMER_LOOKUPS_PER_HOUR);
        return userRepository.findByPhoneNumber(phone).map(customer -> {
            var balance = loyaltyService.customerBalance(customer.getId());
            return new PosCustomerRes(customer.getId(), getCustomerFullName(customer),
                    balance.getAvailablePoints(), balance.getSalesTierName());
        }).orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
    }

    private OrderDetailRes posDetail(Order order) {
        OrderDetailRes result = mapToOrderDetailRes(order);
        DemoPiiMasker.maskOrderDetail(result, orderOwnerUsername(order));
        return result;
    }

    private static String orderOwnerUsername(Order order) {
        if (order == null || order.getCustomer() == null || order.getCustomer().getAccount() == null) {
            return null;
        }
        return order.getCustomer().getAccount().getUsername();
    }

    @Override
    public ShippingFeeRes calculateShippingFee(ShippingFeeCalcReq req) {
        var province = VietnamShippingAreas.requireProvince(req.getProvince());
        String canonicalWard = StringUtils.hasText(req.getWard()) || !StringUtils.hasText(req.getDistrict())
                ? province.requireWard(req.getWard())
                : null;
        return quoteDelivery(province, canonicalWard, req.getTotalWeightGram(), req.getDeliveryLatitude(), req.getDeliveryLongitude());
    }

    private ShippingFeeRes quoteDelivery(VietnamShippingAreas.Province province, String ward, long weight,
            Double latitude, Double longitude) {
        ShippingServiceImpl.validateCoordinates(latitude, longitude);
        if (latitude == null) return noPinQuote(province, ward, weight);

        boolean hoChiMinh = VietnamShippingAreas.HO_CHI_MINH_CODE.equals(province.code());
        if (hoChiMinh && !HoChiMinhShippingBoundary.contains(latitude, longitude)) {
            throw VietnamShippingAreas.invalid("deliveryLatitude", "Ghim giao hàng phải nằm trong TP.HCM.");
        }
        // Legacy district-only quotes have no ward to verify; placeOrder always requires a ward.
        ShippingService.PinAreaMatch areaMatch = StringUtils.hasText(ward)
                ? shippingService.matchPinToArea(province.name(), ward, latitude, longitude)
                : ShippingService.PinAreaMatch.MATCHED;
        // A pin far from the chosen ward is ignored: the no-pin rate for that ward applies.
        if (areaMatch == ShippingService.PinAreaMatch.MISMATCHED) {
            return noPinQuote(province, ward, weight);
        }

        ShippingFeeRes distance = withWeightSurcharge(shippingService.quote(latitude, longitude), weight);
        if (hoChiMinh && areaMatch == ShippingService.PinAreaMatch.MATCHED) return distance;
        // Outside HCM, or when the ward centre cannot be located, never charge less than the no-pin rate.
        ShippingFeeRes flat = flatQuote(province.code(), weight);
        return flat.getShippingFee().compareTo(distance.getShippingFee()) >= 0 ? flat : distance;
    }

    /**
     * TP.HCM spans ~100 km after the 2025 merger, so a chosen ward is priced by the route distance to its
     * centre (cached per ward, so quote and placeOrder agree). Other provinces, legacy district-only
     * quotes and unlocatable wards keep the flat rate.
     */
    private ShippingFeeRes noPinQuote(VietnamShippingAreas.Province province, String ward, long weight) {
        if (VietnamShippingAreas.HO_CHI_MINH_CODE.equals(province.code()) && StringUtils.hasText(ward)) {
            var estimate = shippingService.quoteWard(province.name(), ward);
            if (estimate != null && estimate.isPresent()) return withWeightSurcharge(estimate.get(), weight);
        }
        return flatQuote(province.code(), weight);
    }

    private static long weightSurcharge(long weight) {
        long extraGrams = Math.max(0, weight - 2000);
        return (extraGrams + 499) / 500 * 5_000;
    }

    private static ShippingFeeRes withWeightSurcharge(ShippingFeeRes distance, long weight) {
        long surcharge = weightSurcharge(weight);
        if (surcharge == 0) return distance;
        BigDecimal fee = distance.getShippingFee().add(BigDecimal.valueOf(surcharge)).setScale(2);
        distance.setShippingFee(fee);
        distance.setBaseFee(fee);
        return distance;
    }

    private static ShippingFeeRes flatQuote(String provinceCode, long weight) {
        int baseFee;
        String estimatedDays;
        switch (provinceCode) {
            case VietnamShippingAreas.HO_CHI_MINH_CODE -> {
                baseFee = 25_000;
                estimatedDays = "1 - 2 ngày";
            }
            case "01", "48", "75" -> {
                baseFee = 30_000;
                estimatedDays = "2 - 3 ngày";
            }
            default -> {
                baseFee = 35_000;
                estimatedDays = "3 - 5 ngày";
            }
        }

        BigDecimal fee = BigDecimal.valueOf(baseFee + weightSurcharge(weight)).setScale(2);
        return ShippingFeeRes.builder()
                .method("flat").baseFee(fee).shippingDiscount(BigDecimal.ZERO)
                .shippingFee(fee).estimatedDays(estimatedDays)
                .build();
    }
}
