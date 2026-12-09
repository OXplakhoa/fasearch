package com.springboot.fasearch.modules.payment.service.impl;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.TreeMap;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.service.impl.StockMutationService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService.Application;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.payment.dto.request.PaymentCalculateReq;
import com.springboot.fasearch.modules.payment.dto.request.PaymentProcessReq;
import com.springboot.fasearch.modules.payment.dto.request.PaymentReconcileReq;
import com.springboot.fasearch.modules.payment.dto.response.InvoiceRes;
import com.springboot.fasearch.modules.payment.dto.response.PaymentCalculationRes;
import com.springboot.fasearch.modules.payment.dto.response.PaymentMethodRes;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.entity.Payment;
import com.springboot.fasearch.modules.payment.entity.PaymentMethod;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentMethodRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentRepository;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentService;
import com.springboot.fasearch.modules.payment.service.OrderPaymentRules;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentService.PaymentResult;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;

import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.SecurityUtils;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PaymentServiceImpl implements PaymentService {

    private final OrderRepository orderRepository;
    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final PaymentMethodRepository paymentMethodRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final StockMutationService stockMutationService;
    private final PaymentAttemptRepository attemptRepository;
    private final CheckoutBenefitService checkoutBenefitService;
    private final LoyaltyService loyaltyService;
    private final com.springboot.fasearch.modules.sale.service.SalePricingService salePricing;
    private final com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory statusHistory;

    @Override
    @Transactional(readOnly = true)
    public PaymentCalculationRes calculatePayment(PaymentCalculateReq req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        // 1. Kiểm tra đơn hàng tồn tại
        Order order = orderRepository.findById(req.getOrderId())
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        // 3. Phân quyền: Khách hàng chỉ được tính toán cho đơn của chính mình
        boolean isCustomer = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_" + RoleType.CUSTOMER.name()));

        if (isCustomer) {
            Customer currentCustomer = userRepository.findByAccount_Username(auth.getName())
                    .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
            if (order.getCustomer() == null || !order.getCustomer().getId().equals(currentCustomer.getId())) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }
        }

        // 3b. Phân quyền nội bộ: giống processPayment, đơn POS cần POS_USE, đơn khác cần ORDER_COLLECT_CASH.
        boolean posOrderCalc = order.isPos();
        if (!isCustomer && !SecurityUtils.hasPermission(posOrderCalc ? Permission.POS_USE : Permission.ORDER_COLLECT_CASH)) {
            throw new AppException(ErrorCode.ACCESS_DENIED);
        }
        if (!isCustomer && order.getCustomer() != null && SecurityUtils.isDemoAccount()) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }

        // 2. Chặn đơn ở trạng thái kết thúc không thể thanh toán
        if (order.getStatus() == OrderStatus.CANCELLED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã bị hủy, không thể tính toán thanh toán");
        }
        if (order.getStatus() == OrderStatus.RETURNED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng đã được hoàn trả, không thể tính toán thanh toán");
        }

        if (posOrderCalc && order.getStatus() == OrderStatus.DRAFT) {
            if (!order.isOpenPosDraft()) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Nháp POS đã đóng hoặc hết hạn.");
            }
            var quote = checkoutBenefitService.quotePosDraft(order, req.getVoucherCode(),
                    LoyaltyService.parsePoints(req.getRedeemedPoints()));
            return PaymentCalculationRes.builder()
                    .subTotal(quote.getSubTotal()).redeemedPoints(quote.getRedeemedPoints())
                    .voucherDiscount(quote.getVoucherDiscount()).pointDiscount(quote.getPointsDiscount())
                    .tierName(quote.getTierName()).tierDiscountPercent(quote.getTierDiscountPercent())
                    .tierDiscount(quote.getTierDiscount()).tierShippingDiscount(BigDecimal.ZERO)
                    .shippingFee(BigDecimal.ZERO).taxVat(quote.getVatAmount())
                    .finalAmount(quote.getMerchandiseAmountDue()).build();
        }

        // 4. Tính tổng tiền hàng (subTotal)
        BigDecimal subTotal = BigDecimal.ZERO;
        if (order.getDetails() != null) {
            for (OrderDetail detail : order.getDetails()) {
                BigDecimal lineTotal = detail.getUnitPrice().multiply(BigDecimal.valueOf(detail.getQuantity()));
                subTotal = subTotal.add(lineTotal);
            }
        }

        BigDecimal voucherDiscount = order.getDiscountAmount() == null ? BigDecimal.ZERO : order.getDiscountAmount();
        int requestedPoints = LoyaltyService.parsePoints(req.getRedeemedPoints());
        if (req.getVoucherCode() != null && !req.getVoucherCode().isBlank()
                && !req.getVoucherCode().trim().equalsIgnoreCase(order.getVoucherCode())) {
            throw new AppException(order.getLoyaltyQuoteFingerprint() == null ? ErrorCode.INVALID_REQUEST : ErrorCode.QUOTE_CHANGED,
                    "Voucher must match the persisted order snapshot");
        }

        BigDecimal tierDiscount = order.getTierDiscount() != null ? order.getTierDiscount() : BigDecimal.ZERO;
        BigDecimal pointDiscount;
        if (order.getLoyaltyQuoteFingerprint() != null) {
            if (req.getRedeemedPoints() != null && requestedPoints != (order.getRedeemedPoints() == null ? 0 : order.getRedeemedPoints())) {
                throw new AppException(ErrorCode.QUOTE_CHANGED);
            }
            pointDiscount = order.getPointsDiscount() == null ? BigDecimal.ZERO : order.getPointsDiscount();
        } else if (order.getVoucherCode() != null) {
            if (requestedPoints > 0) throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn Voucher cũ không thể thêm điểm chỉ theo yêu cầu.");
            pointDiscount = BigDecimal.ZERO;
        } else {
            // Pre-S2 non-voucher calculation remains a display-only legacy preview.
            pointDiscount = BigDecimal.ZERO;
            if (requestedPoints > 0) {
                if (order.getCustomer() == null) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn của khách vãng lai không thể dùng điểm thành viên.");
                }
                int availablePoints = order.getCustomer().getAccumulatePoint() == null
                        ? 0 : order.getCustomer().getAccumulatePoint();
                if (requestedPoints > availablePoints) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Số điểm yêu cầu vượt quá số dư cũ.");
                }
                pointDiscount = BigDecimal.valueOf(requestedPoints).multiply(BigDecimal.valueOf(1000))
                        .setScale(2, RoundingMode.HALF_UP);
                BigDecimal remaining = subTotal.subtract(tierDiscount).subtract(voucherDiscount);
                if (remaining.signum() > 0 && pointDiscount.compareTo(remaining) > 0) pointDiscount = remaining;
            }
        }

        // 7. Lấy phí vận chuyển
        BigDecimal shippingFee = order.getShippingFee() != null ? order.getShippingFee() : BigDecimal.ZERO;

        // 8. Tính tổng tiền thực trả (finalAmount)
        BigDecimal netProductAmount = subTotal.subtract(tierDiscount).subtract(voucherDiscount).subtract(pointDiscount);
        if (netProductAmount.compareTo(BigDecimal.ZERO) < 0) {
            netProductAmount = BigDecimal.ZERO;
        }
        BigDecimal finalAmount = netProductAmount.add(shippingFee).setScale(2, RoundingMode.HALF_UP);

        // 9. Giá đã bao gồm VAT 10%: VAT là phần nằm trong tổng tiền thực trả
        BigDecimal taxVat = com.springboot.fasearch.common.util.VatMath.includedIn(finalAmount);

        return PaymentCalculationRes.builder()
                .subTotal(subTotal.setScale(2, RoundingMode.HALF_UP))
                .redeemedPoints(order.getLoyaltyQuoteFingerprint() != null
                        ? (order.getRedeemedPoints() == null ? 0 : order.getRedeemedPoints())
                        : (order.getVoucherCode() == null ? requestedPoints : 0))
                .voucherDiscount(voucherDiscount.setScale(2, RoundingMode.HALF_UP))
                .pointDiscount(pointDiscount.setScale(2, RoundingMode.HALF_UP))
                .tierName(order.getTierName())
                .tierDiscountPercent(order.getTierDiscountPercent())
                .tierDiscount(tierDiscount)
                .tierShippingDiscount(order.getTierShippingDiscount())
                .shippingFee(shippingFee.setScale(2, RoundingMode.HALF_UP))
                .taxVat(taxVat)
                .finalAmount(finalAmount)
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public List<PaymentMethodRes> getPaymentMethods() {
        return paymentMethodRepository.findByStatus("ACTIVE").stream()
                .map(method -> PaymentMethodRes.builder()
                        .id(method.getId())
                        .methodCode(method.getType())
                        .methodName(method.getName())
                        .status(method.getStatus())
                        .note(method.getNote())
                        .build())
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public PaymentResult processPayment(PaymentProcessReq req) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }

        // 1. Lock order so duplicate collection attempts observe the first invoice.
        Order order = orderRepository.findByIdForUpdate(req.getOrderId())
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        boolean posOrder = order.isPos();
        if (SecurityUtils.hasRole(RoleType.CUSTOMER.name())
                || !SecurityUtils.hasPermission(posOrder ? Permission.POS_USE : Permission.ORDER_COLLECT_CASH)) {
            throw new AppException(ErrorCode.ACCESS_DENIED);
        }
        if ((req.getIntent() != null && (req.getIntent() == PaymentProcessReq.Intent.POS) != posOrder)
                || req.getPaymentMethodCode() != PaymentMethodType.CASH) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Phương thức thu tiền không phù hợp với đơn.");
        }

        boolean posDraft = posOrder && order.getStatus() == OrderStatus.DRAFT;
        int requestedPoints = LoyaltyService.parsePoints(req.getRedeemedPoints());
        boolean hasQuoteFingerprint = req.getQuoteFingerprint() != null && !req.getQuoteFingerprint().isBlank();
        boolean hasBenefitInput = (req.getVoucherCode() != null && !req.getVoucherCode().isBlank())
                || requestedPoints > 0 || hasQuoteFingerprint;
        if (!posOrder && hasBenefitInput) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Các trường ưu đãi POS chỉ được chấp nhận cho đơn POS.");
        }

        Invoice previousInvoice = invoiceRepository.findByOrderId(order.getId()).orElse(null);
        boolean sourcingRemainderCod = order.isSourcingOrder()
                && previousInvoice != null
                && previousInvoice.getStatus() == PaymentStatus.PENDING
                && order.getRemainingCodAmount() != null
                && order.getRemainingCodAmount().signum() > 0;
        if (previousInvoice != null && !sourcingRemainderCod) {
            if (posOrder && order.getStatus() == OrderStatus.COMPLETED
                    && previousInvoice.getStatus() == PaymentStatus.PAID && order.getLoyaltyQuoteFingerprint() != null) {
                if (!matchesPosReplay(req, order, previousInvoice, requestedPoints)) {
                    throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
                }
                return new PaymentResult(invoiceResponse(previousInvoice, order), true);
            }
            throw new AppException(ErrorCode.ORDER_ALREADY_PAID);
        }
        if (posDraft && !order.isOpenPosDraft()) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Nháp POS đã đóng hoặc hết hạn.");
        }
        if (posDraft && !hasQuoteFingerprint) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cần báo giá mới để thu tiền đơn POS.");
        }
        if (posOrder ? !posDraft : order.getStatus() != OrderStatus.SHIPPING) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn hàng không ở trạng thái có thể thanh toán.");
        }
        if (!posOrder && !OrderPaymentRules.acceptsCod(order, attemptRepository.existsByOrder_Id(order.getId()))) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Phương thức thu tiền không phù hợp với đơn.");
        }
        Employee employee = employeeRepository.findByAccount_Username(auth.getName()).orElse(null);
        PaymentMethod paymentMethod = activeCashMethod();

        if (posDraft) {
            // Re-price at the live sale state; a changed price makes the quote fingerprint stale (409 4107).
            salePricing.repriceLines(order.getDetails());
            Long customerId = order.getCustomer() == null ? null : order.getCustomer().getId();
            var fixedTier = CheckoutBenefitService.posTierSnapshot(order);
            Application benefit = fixedTier == null
                    ? checkoutBenefitService.preparePosPayment(order.getDetails(), customerId, req.getVoucherCode(),
                            requestedPoints, req.getQuoteFingerprint())
                    : checkoutBenefitService.preparePosPayment(order.getDetails(), customerId, req.getVoucherCode(),
                            requestedPoints, req.getQuoteFingerprint(), fixedTier);
            BigDecimal subtotal = BigDecimal.ZERO;
            for (OrderDetail detail : order.getDetails()) {
                BigDecimal lineTotal = detail.getUnitPrice().multiply(BigDecimal.valueOf(detail.getQuantity()));
                subtotal = subtotal.add(lineTotal);
                detail.setDiscountAmount(benefit.discountBySku().getOrDefault(
                        detail.getVariant().getId(), BigDecimal.ZERO.setScale(2)));
                detail.setPointsDiscountAmount(benefit.loyaltyQuote().pointsDiscountBySku().getOrDefault(
                        detail.getVariant().getId(), BigDecimal.ZERO.setScale(2)));
            }
            order.setDiscountAmount(benefit.discount());
            order.setPointsDiscount(benefit.loyaltyQuote().pointsDiscount());
            checkoutBenefitService.applySnapshot(order, benefit);
            CheckoutBenefitService.applyTierSnapshot(order, benefit.tierBenefit(), BigDecimal.ZERO);
            BigDecimal shipping = order.getShippingFee() == null ? BigDecimal.ZERO : order.getShippingFee();
            order.setTotalAmount(subtotal.subtract(benefit.tierBenefit().discount()).subtract(benefit.discount()).subtract(benefit.loyaltyQuote().pointsDiscount())
                    .add(shipping).setScale(2, RoundingMode.HALF_UP));
            checkoutBenefitService.recordHold(order.getId(), benefit);
        }

        BigDecimal totalAmount = requireRecordedTotal(order);
        BigDecimal payableNow = sourcingRemainderCod ? order.getRemainingCodAmount() : totalAmount;
        BigDecimal cashReceived = req.getAmountPaid().setScale(2, RoundingMode.HALF_UP);
        if (req.getAmountPaid().compareTo(payableNow) < 0) {
            throw new AppException(ErrorCode.PAYMENT_AMOUNT_INSUFFICIENT);
        }
        if (payableNow.signum() == 0 && cashReceived.signum() != 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn không phải thu cần ghi nhận số tiền bằng 0.");
        }

        if (sourcingRemainderCod) {
            previousInvoice.setEmployee(employee);
            previousInvoice.setTotalActualPaid(totalAmount);
            previousInvoice.setVatAmount(com.springboot.fasearch.common.util.VatMath.includedIn(totalAmount));
            BigDecimal priorCash = previousInvoice.getCashReceived() == null ? BigDecimal.ZERO : previousInvoice.getCashReceived();
            previousInvoice.setCashReceived(priorCash.add(cashReceived));
            previousInvoice.setCashChange(cashReceived.subtract(payableNow).setScale(2, RoundingMode.HALF_UP));
            previousInvoice.setStatus(PaymentStatus.PAID);
            if (req.getNote() != null && !req.getNote().isBlank()) {
                previousInvoice.setNote((previousInvoice.getNote() == null ? "" : previousInvoice.getNote() + " | ") + req.getNote().trim());
            }
            Invoice savedInvoice = invoiceRepository.save(previousInvoice);
            Payment codPayment = Payment.builder()
                    .invoice(savedInvoice)
                    .paymentMethod(paymentMethod)
                    .amount(payableNow)
                    .transactionCode("TXN-" + savedInvoice.getInvoiceCode() + "-COD")
                    .status(PaymentStatus.PAID)
                    .note(req.getNote())
                    .build();
            paymentRepository.save(codPayment);
            return new PaymentResult(invoiceResponse(savedInvoice, order), false);
        }

        // Keep voucher/customer locks ahead of SKU locks and invoice number allocation.
        checkoutBenefitService.consume(order.getId());
        if (order.getLoyaltyQuoteFingerprint() != null) {
            loyaltyService.settleOrder(order, totalAmount);
        } else {
            loyaltyService.settleLegacyEarn(order, totalAmount);
        }

        if (posDraft) {
            var changes = new TreeMap<Long, Long>();
            for (OrderDetail detail : order.getDetails()) {
                changes.merge(detail.getVariant().getId(), -(long) detail.getQuantity(), Long::sum);
            }
            stockMutationService.applyPhysicalChanges(changes, false);
            salePricing.claimPricedLines(order.getDetails());
            order.setStatus(OrderStatus.COMPLETED);
            orderRepository.save(order);
            statusHistory.record(order.getId(), OrderStatus.COMPLETED, auth.getName(), null);
        } else {
            orderRepository.save(order);
        }
        Invoice invoice = recordCashInvoice(order, employee, paymentMethod, cashReceived, req.getNote());
        return new PaymentResult(invoiceResponse(invoice, order), false);
    }

    @Override
    @Transactional
    public InvoiceRes reconcileCash(PaymentReconcileReq req) {
        if (SecurityUtils.hasRole(RoleType.CUSTOMER.name())
                || !SecurityUtils.hasPermission(Permission.ORDER_COLLECT_CASH)) {
            throw new AppException(ErrorCode.ACCESS_DENIED);
        }
        Order order = orderRepository.findByIdForUpdate(req.orderId())
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        if (!OrderPaymentRules.canReconcile(order, invoiceRepository.findByOrderId(order.getId()).orElse(null),
                attemptRepository.existsByOrder_Id(order.getId()))
                || req.evidence() == null || req.evidence().isBlank()
                || req.amountPaid() == null || req.amountPaid().compareTo(order.getTotalAmount()) != 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn không đủ điều kiện đối soát tiền mặt.");
        }
        checkoutBenefitService.requireConsumed(order.getId());
        loyaltyService.requireConsumed(order);
        String actor = SecurityUtils.getCurrentUsername().orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        Employee employee = employeeRepository.findByAccount_Username(actor).orElse(null);
        Invoice invoice = recordCashInvoice(order, employee, activeCashMethod(), req.amountPaid(),
                "[RECONCILED_CASH] " + actor + ": " + req.evidence().trim());
        return invoiceResponse(invoice, order);
    }

    private PaymentMethod activeCashMethod() {
        return paymentMethodRepository.findByTypeAndStatus(PaymentMethodType.CASH, "ACTIVE")
                .orElseThrow(() -> new AppException(ErrorCode.PAYMENT_METHOD_NOT_FOUND));
    }

    private BigDecimal requireRecordedTotal(Order order) {
        if (order.getTotalAmount() == null || order.getTotalAmount().signum() < 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tổng tiền đơn hàng chưa được ghi nhận, không thể thu tiền mặt.");
        }
        return order.getTotalAmount();
    }

    private Invoice recordCashInvoice(Order order, Employee employee, PaymentMethod paymentMethod,
            BigDecimal cashReceived, String note) {
        BigDecimal totalActualPaid = order.getTotalAmount();
        // 9. Sinh mã hóa đơn duy nhất dạng HD-YYYYMMDD-XXX. Serialize code allocation per DB
        //    transaction so concurrent settlements cannot observe the same count/existence result.
        invoiceRepository.lockInvoiceCodeGeneration(0x4641534541524348L); // 'FASEARCH' advisory key
        String dateStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String prefix = "HD-" + dateStr + "-";
        long countToday = invoiceRepository.countByInvoiceCodeStartingWith(prefix) + 1;
        String invoiceCode = String.format("%s%03d", prefix, countToday);
        while (invoiceRepository.existsByInvoiceCode(invoiceCode)) {
            countToday++;
            invoiceCode = String.format("%s%03d", prefix, countToday);
        }

        // 10. Lưu thông tin hóa đơn (Invoice)
        Invoice invoice = Invoice.builder()
                .invoiceCode(invoiceCode)
                .order(order)
                .employee(employee)
                .paymentMethodCode(paymentMethod.getType())
                .vatAmount(com.springboot.fasearch.common.util.VatMath.includedIn(totalActualPaid))
                .totalActualPaid(totalActualPaid)
                .cashReceived(cashReceived)
                .cashChange(cashReceived.subtract(totalActualPaid).setScale(2, RoundingMode.HALF_UP))
                .status(PaymentStatus.PAID)
                .note(note)
                .build();
        invoice = invoiceRepository.save(invoice);

        // 11. Lưu thông tin giao dịch thanh toán (Payment)
        String transactionCode = "TXN-" + invoice.getInvoiceCode();
        if (totalActualPaid.signum() > 0) {
            Payment payment = Payment.builder()
                    .invoice(invoice)
                    .paymentMethod(paymentMethod)
                    .amount(totalActualPaid)
                    .transactionCode(transactionCode)
                    .status(PaymentStatus.PAID)
                    .note(note)
                    .build();
            paymentRepository.save(payment);
        }
        return invoice;
    }

    private boolean matchesPosReplay(PaymentProcessReq request, Order order, Invoice invoice, int requestedPoints) {
        if (invoice.getPaymentMethodCode() != request.getPaymentMethodCode()
                || invoice.getCashReceived() == null
                || invoice.getCashReceived().compareTo(request.getAmountPaid()) != 0
                || !Objects.equals(invoice.getNote(), request.getNote())
                || requestedPoints != (order.getRedeemedPoints() == null ? 0 : order.getRedeemedPoints())
                || !normalizeCode(request.getVoucherCode()).equals(normalizeCode(order.getVoucherCode()))) return false;
        boolean hasBenefit = !normalizeCode(order.getVoucherCode()).isEmpty() || requestedPoints > 0;
        if (hasBenefit) return Objects.equals(request.getQuoteFingerprint(), order.getLoyaltyQuoteFingerprint());
        return request.getQuoteFingerprint() == null || request.getQuoteFingerprint().isBlank()
                || Objects.equals(request.getQuoteFingerprint(), order.getLoyaltyQuoteFingerprint());
    }

    private InvoiceRes invoiceResponse(Invoice invoice, Order order) {
        boolean s2 = order.getLoyaltyQuoteFingerprint() != null;
        return InvoiceRes.builder().invoiceId(invoice.getId()).invoiceCode(invoice.getInvoiceCode())
                .orderId(order.getId()).orderCode(order.getOrderCode())
                .totalActualPaid(invoice.getTotalActualPaid()).vatAmount(invoice.getVatAmount())
                .cashReceived(invoice.getCashReceived()).cashChange(invoice.getCashChange())
                .paymentStatus(invoice.getStatus()).paymentMethod(invoice.getPaymentMethodCode())
                .note(invoice.getNote()).issuedAt(invoice.getIssuedAt() == null ? LocalDateTime.now() : invoice.getIssuedAt())
                .redeemedPoints(s2 ? (order.getRedeemedPoints() == null ? 0 : order.getRedeemedPoints()) : null)
                .tierName(order.getTierName())
                .tierDiscountPercent(order.getTierDiscountPercent())
                .tierDiscount(order.getTierDiscount())
                .tierShippingDiscount(order.getTierShippingDiscount())
                .pointsDiscount(s2 ? order.getPointsDiscount() : null)
                .loyaltyPolicyId(s2 ? order.getLoyaltyPolicyId() : null)
                .loyaltyPolicyVersion(s2 ? order.getLoyaltyPolicyVersion() : null)
                .redeemCurrencyPerPointSnapshot(s2 ? order.getRedeemCurrencyPerPointSnapshot() : null)
                .earnedPoints(s2 && order.getLoyaltyPolicyId() != null ? order.getEarnedPoints() : null)
                .build();
    }

    private static String normalizeCode(String code) {
        return code == null ? "" : code.strip().toUpperCase(Locale.ROOT);
    }
}
