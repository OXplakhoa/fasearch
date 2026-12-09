package com.springboot.fasearch.modules.payment.service.impl;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.entity.CheckoutPaymentMode;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.payment.service.OrderPaymentRules;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.dto.request.PaymentAttemptCreateReq;
import com.springboot.fasearch.modules.payment.dto.response.PaymentAttemptRes;
import com.springboot.fasearch.modules.payment.entity.PaymentAttempt;
import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentEvent;
import com.springboot.fasearch.modules.payment.entity.PaymentEventStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.ProviderEventOutcome;
import com.springboot.fasearch.modules.payment.entity.ProviderEventResult;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentEventRepository;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.entity.Payment;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentMethodRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentRepository;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentAttemptService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.payment.entity.PaymentMethod;
import com.springboot.fasearch.modules.payment.entity.PaymentPurpose;
import com.springboot.fasearch.modules.sourcing.service.SourcingDepositService;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.SecurityUtils;

@Service
public class PaymentAttemptServiceImpl implements PaymentAttemptService {
    private static final String RETRY_MARKER = "~r";
    private static final int MAX_BASE_KEY_LENGTH = 90;

    private final PaymentAttemptRepository attemptRepository;
    private final PaymentEventRepository eventRepository;
    private final OrderRepository orderRepository;
    private final UserRepository userRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentMethodRepository paymentMethodRepository;
    private final PaymentRepository paymentRepository;
    private final CheckoutBenefitService checkoutBenefitService;
    private final LoyaltyService loyaltyService;
    private final com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory statusHistory;
    private final SourcingDepositService sourcingDepositService;

    public PaymentAttemptServiceImpl(
            PaymentAttemptRepository attemptRepository,
            PaymentEventRepository eventRepository,
            OrderRepository orderRepository,
            UserRepository userRepository,
            InvoiceRepository invoiceRepository,
            PaymentMethodRepository paymentMethodRepository,
            PaymentRepository paymentRepository,
            CheckoutBenefitService checkoutBenefitService,
            LoyaltyService loyaltyService,
            com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory statusHistory) {
        this(attemptRepository, eventRepository, orderRepository, userRepository, invoiceRepository,
                paymentMethodRepository, paymentRepository, checkoutBenefitService, loyaltyService,
                statusHistory, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public PaymentAttemptServiceImpl(
            PaymentAttemptRepository attemptRepository,
            PaymentEventRepository eventRepository,
            OrderRepository orderRepository,
            UserRepository userRepository,
            InvoiceRepository invoiceRepository,
            PaymentMethodRepository paymentMethodRepository,
            PaymentRepository paymentRepository,
            CheckoutBenefitService checkoutBenefitService,
            LoyaltyService loyaltyService,
            com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory statusHistory,
            SourcingDepositService sourcingDepositService) {
        this.attemptRepository = attemptRepository;
        this.eventRepository = eventRepository;
        this.orderRepository = orderRepository;
        this.userRepository = userRepository;
        this.invoiceRepository = invoiceRepository;
        this.paymentMethodRepository = paymentMethodRepository;
        this.paymentRepository = paymentRepository;
        this.checkoutBenefitService = checkoutBenefitService;
        this.loyaltyService = loyaltyService;
        this.statusHistory = statusHistory;
        this.sourcingDepositService = sourcingDepositService;
    }

    @Override
    @Transactional
    public PaymentAttemptRes create(PaymentAttemptCreateReq request) {
        Customer customer = currentCustomer();
        Order order = orderRepository.findOwnedByIdForUpdate(request.getOrderId(), customer.getId())
                .orElseThrow(() -> new AppException(orderRepository.existsById(request.getOrderId())
                        ? ErrorCode.FORBIDDEN : ErrorCode.ORDER_NOT_FOUND));
        PaymentProvider provider = request.getProvider();
        if (!OrderPaymentRules.acceptsProvider(order, provider)
                || !OrderPaymentRules.providerPayableStage(order.getStatus())
                || order.getTotalAmount() == null || order.getTotalAmount().signum() <= 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đơn không thể thanh toán qua cổng đã chọn.");
        }

        String legacyKey = request.getIdempotencyKey().strip();
        String key = com.springboot.fasearch.modules.payment.service.IdempotencyKeys.scope(
                customer.getId(), "ORDER", legacyKey);
        PaymentAttempt latest = resolveLatest(order, provider, key);
        if (latest == null) {
            // Attempts created before keys were scoped per customer keep working for their own order.
            latest = resolveLegacy(order, provider, legacyKey);
        }
        if (latest != null && !isRetryable(latest.getStatus())) {
            return response(latest);
        }
        if (invoiceRepository.findByOrderId(order.getId()).isPresent()) {
            throw new AppException(ErrorCode.ORDER_ALREADY_PAID);
        }

        // A second key must not open another charge while an existing charge is unresolved.
        for (PaymentAttempt previous : attemptRepository.findByOrder_Id(order.getId())) {
            if (!isRetryable(previous.getStatus())) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Đơn đã có lần thanh toán cần hoàn tất hoặc đối soát.");
            }
        }
        if (order.getCheckoutPaymentMode() == null) {
            order.setCheckoutPaymentMode(CheckoutPaymentMode.valueOf(provider.name()));
        }
        if (latest == null) {
            return response(attemptRepository.save(newAttempt(order, provider, key)));
        }
        String prefix = retryPrefix(key);
        long sequence = attemptRepository.countByProviderAndOrder_IdAndIdempotencyKeyStartingWith(
                provider, order.getId(), prefix) + 1;
        String retryKey = prefix + sequence;
        while (attemptRepository.findByProviderAndIdempotencyKey(provider, retryKey).isPresent()) {
            sequence++;
            retryKey = prefix + sequence;
        }
        return response(attemptRepository.save(newAttempt(order, provider, retryKey)));
    }

    // Newest attempt of the key family (the key itself, then "<key>~r<n>"), or null when the key is unused.
    private PaymentAttempt resolveLatest(Order order, PaymentProvider provider, String key) {
        PaymentAttempt existing = attemptRepository.findByProviderAndIdempotencyKey(provider, key).orElse(null);
        if (existing == null) {
            return null;
        }
        if (existing.getOrder() == null || !existing.getOrder().getId().equals(order.getId())) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Khóa thanh toán đã thuộc về giao dịch khác.");
        }
        return attemptRepository
                .findFirstByProviderAndOrder_IdAndIdempotencyKeyStartingWithOrderByIdDesc(
                        provider, order.getId(), retryPrefix(key))
                .orElse(existing);
    }

    private PaymentAttempt resolveLegacy(Order order, PaymentProvider provider, String legacyKey) {
        PaymentAttempt existing = attemptRepository.findByProviderAndIdempotencyKey(provider, legacyKey).orElse(null);
        if (existing == null || existing.getOrder() == null || !existing.getOrder().getId().equals(order.getId())) {
            return null;
        }
        return attemptRepository
                .findFirstByProviderAndOrder_IdAndIdempotencyKeyStartingWithOrderByIdDesc(
                        provider, order.getId(), retryPrefix(legacyKey))
                .orElse(existing);
    }

    private static boolean isRetryable(PaymentAttemptStatus status) {
        return status == PaymentAttemptStatus.FAILED || status == PaymentAttemptStatus.CANCELLED
                || status == PaymentAttemptStatus.EXPIRED;
    }

    // Retry keys are "<client key>~r<n>"; the client key is clipped so the derived key fits the 100-char column.
    private static String retryPrefix(String key) {
        String base = key.length() > MAX_BASE_KEY_LENGTH ? key.substring(0, MAX_BASE_KEY_LENGTH) : key;
        return base + RETRY_MARKER;
    }

    private PaymentAttempt newAttempt(Order order, PaymentProvider provider, String idempotencyKey) {
        return PaymentAttempt.builder()
                .order(order).provider(provider)
                .amount(order.getTotalAmount()).currency("VND")
                .status(PaymentAttemptStatus.CREATED)
                .idempotencyKey(idempotencyKey)
                .providerReference("SKELETON-" + UUID.randomUUID())
                .createdAt(LocalDateTime.now()).updatedAt(LocalDateTime.now())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public PaymentAttemptRes get(Long id) {
        Customer customer = currentCustomer();
        PaymentAttempt attempt = attemptRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy lần thanh toán."));
        Customer owner = attempt.getOrder() != null
                ? attempt.getOrder().getCustomer()
                : (attempt.getSourcingQuote() != null && attempt.getSourcingQuote().getRequest() != null
                        ? attempt.getSourcingQuote().getRequest().getCustomer()
                        : null);
        if (owner == null || !owner.getId().equals(customer.getId())) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }
        return response(attempt);
    }

    @Override
    @Transactional
    public PaymentAttemptRes attachProviderSession(Long id, String reference, String checkoutUrl) {
        PaymentAttempt attempt = attemptRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy lần thanh toán."));
        if (attempt.getProviderCheckoutUrl() != null && !attempt.getProviderCheckoutUrl().isBlank()) {
            return response(attempt);
        }
        attempt.setProviderReference(reference);
        attempt.setProviderSessionId(reference);
        attempt.setProviderCheckoutUrl(checkoutUrl);
        attempt.setUpdatedAt(LocalDateTime.now());
        return response(attemptRepository.save(attempt));
    }

    @Override
    @Transactional
    public ProviderEventResult recordProviderEvent(PaymentEventCommand command) {
        PaymentAttempt attempt = attemptRepository.findByProviderAndProviderReferenceForUpdate(
                command.provider(), command.providerReference())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy lần thanh toán."));
        if (command.amount() == null || command.amount().compareTo(attempt.getAmount()) != 0
                || command.currency() == null || !command.currency().equalsIgnoreCase(attempt.getCurrency())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Số tiền hoặc tiền tệ từ nhà cung cấp không khớp.");
        }
        PaymentEvent existing = eventRepository.findByProviderAndProviderEventId(
                command.provider(), command.providerEventId()).orElse(null);
        if (existing != null) {
            if (existing.getPayloadSha256().equals(command.payloadSha256())) {
                return isTerminal(attempt.getStatus())
                        ? ProviderEventResult.ALREADY_CONFIRMED
                        : ProviderEventResult.DUPLICATE;
            }
            throw new AppException(ErrorCode.DATA_CONFLICT, "Dữ liệu sự kiện từ nhà cung cấp đã thay đổi.");
        }
        if (command.outcome() == ProviderEventOutcome.SUCCESS) {
            return settleVerifiedSuccess(attempt, command);
        }
        if (isTerminal(attempt.getStatus())) {
            eventRepository.save(PaymentEvent.builder()
                    .provider(command.provider()).providerEventId(command.providerEventId())
                    .attempt(attempt).order(attempt.getOrder()).payloadSha256(command.payloadSha256())
                    .status(PaymentEventStatus.DUPLICATE).receivedAt(LocalDateTime.now())
                    .processedAt(LocalDateTime.now()).build());
            return ProviderEventResult.ALREADY_CONFIRMED;
        }
        PaymentEventStatus eventStatus = PaymentEventStatus.PROCESSED;
        PaymentAttemptStatus next = attempt.getStatus();
        if (command.outcome() == ProviderEventOutcome.PENDING) {
            if (next == PaymentAttemptStatus.CREATED) {
                next = PaymentAttemptStatus.PENDING;
            }
        } else if (command.outcome() == ProviderEventOutcome.FAILURE) {
            next = PaymentAttemptStatus.FAILED;
        } else if (command.outcome() == ProviderEventOutcome.CANCELLED) {
            next = PaymentAttemptStatus.CANCELLED;
        } else if (command.outcome() == ProviderEventOutcome.EXPIRED) {
            next = PaymentAttemptStatus.EXPIRED;
        }
        attempt.setStatus(next);
        attempt.setUpdatedAt(LocalDateTime.now());
        attemptRepository.save(attempt);
        eventRepository.save(PaymentEvent.builder()
                .provider(command.provider()).providerEventId(command.providerEventId())
                .attempt(attempt).order(attempt.getOrder()).payloadSha256(command.payloadSha256())
                .status(eventStatus).receivedAt(LocalDateTime.now())
                .processedAt(LocalDateTime.now()).build());
        return ProviderEventResult.APPLIED;
    }

    private static boolean isTerminal(PaymentAttemptStatus status) {
        return status == PaymentAttemptStatus.SETTLED
                || status == PaymentAttemptStatus.FAILED
                || status == PaymentAttemptStatus.CANCELLED
                || status == PaymentAttemptStatus.EXPIRED
                || status == PaymentAttemptStatus.REVIEW_REQUIRED
                || status == PaymentAttemptStatus.REFUNDED;
    }

    private ProviderEventResult settleVerifiedSuccess(PaymentAttempt attempt, PaymentEventCommand command) {
        if (attempt.getStatus() == PaymentAttemptStatus.SETTLED
                || attempt.getStatus() == PaymentAttemptStatus.REVIEW_REQUIRED
                || attempt.getStatus() == PaymentAttemptStatus.REFUNDED) {
            eventRepository.save(PaymentEvent.builder()
                    .provider(command.provider()).providerEventId(command.providerEventId())
                    .attempt(attempt).order(attempt.getOrder()).payloadSha256(command.payloadSha256())
                    .status(PaymentEventStatus.DUPLICATE).receivedAt(LocalDateTime.now())
                    .processedAt(LocalDateTime.now()).build());
            return ProviderEventResult.ALREADY_CONFIRMED;
        }
        if (attempt.getPaymentPurpose() == PaymentPurpose.SOURCING_DEPOSIT) {
            if (sourcingDepositService == null) {
                throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, "Dịch vụ đặt cọc tìm hàng chưa sẵn sàng.");
            }
            java.util.Optional<String> reviewReason = sourcingDepositService.settleDepositSuccess(
                    attempt, command, this::nextInvoiceCode);
            if (reviewReason.isPresent()) {
                markReview(attempt, command, reviewReason.get());
            }
            return ProviderEventResult.APPLIED;
        }
        Order order = orderRepository.findByIdForUpdate(attempt.getOrder().getId())
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        if (!OrderPaymentRules.acceptsProvider(order, attempt.getProvider())
                || !OrderPaymentRules.providerPayableStage(order.getStatus())) {
            markReview(attempt, command, "order channel, mode or stage does not allow settlement");
            return ProviderEventResult.APPLIED;
        }
        if (attempt.getStatus() == PaymentAttemptStatus.CANCELLED
                || attempt.getStatus() == PaymentAttemptStatus.EXPIRED) {
            markReview(attempt, command, "late provider success after cancel/expiry; manual review required");
            return ProviderEventResult.APPLIED;
        }
        if (order.getTotalAmount() == null || order.getTotalAmount().signum() <= 0
                || attempt.getAmount() == null || attempt.getAmount().compareTo(order.getTotalAmount()) != 0) {
            markReview(attempt, command, "provider amount no longer matches the payable order total");
            return ProviderEventResult.APPLIED;
        }
        if (invoiceRepository.findByOrderId(order.getId()).isPresent()) {
            markReview(attempt, command, "a different settlement already exists for the order");
            return ProviderEventResult.APPLIED;
        }
        PaymentMethodType methodType = attempt.getProvider()
                == PaymentProvider.VNPAY
                ? PaymentMethodType.VNPAY_QR : PaymentMethodType.STRIPE;
        PaymentMethod paymentMethod = paymentMethodRepository.findByTypeAndStatus(methodType, "ACTIVE")
                .orElseThrow(() -> new AppException(ErrorCode.PAYMENT_PROVIDER_NOT_CONFIGURED));
        BigDecimal totalAmount = order.getTotalAmount();
        checkoutBenefitService.consume(order.getId());
        if (order.getLoyaltyQuoteFingerprint() != null) {
            loyaltyService.settleOrder(order, totalAmount);
        } else {
            loyaltyService.settleLegacyEarn(order, totalAmount);
        }
        String invoiceCode = nextInvoiceCode();
        BigDecimal vatAmount = com.springboot.fasearch.common.util.VatMath.includedIn(totalAmount);
        Invoice invoice = Invoice.builder()
                .invoiceCode(invoiceCode)
                .order(order)
                .employee(null)
                .paymentMethodCode(paymentMethod.getType())
                .vatAmount(vatAmount)
                .totalActualPaid(totalAmount)
                .cashReceived(totalAmount)
                .cashChange(BigDecimal.ZERO)
                .status(PaymentStatus.PAID)
                .note("Provider " + attempt.getProvider() + " " + attempt.getProviderReference())
                .build();
        invoice = invoiceRepository.save(invoice);
        Payment payment = Payment.builder()
                .invoice(invoice)
                .paymentMethod(paymentMethod)
                .amount(totalActualPaid(invoice))
                .transactionCode("PROV-" + attempt.getId() + "-" + command.providerEventId())
                .status(PaymentStatus.PAID)
                .note(invoice.getNote())
                .build();
        paymentRepository.save(payment);
        if (order.getStatus() == OrderStatus.PENDING) {
            order.setStatus(OrderStatus.CONFIRMED);
            orderRepository.save(order);
            statusHistory.record(order.getId(), OrderStatus.CONFIRMED, null, null);
        }
        attempt.setStatus(PaymentAttemptStatus.SETTLED);
        attempt.setUpdatedAt(LocalDateTime.now());
        attemptRepository.save(attempt);
        eventRepository.save(PaymentEvent.builder()
                .provider(command.provider()).providerEventId(command.providerEventId())
                .attempt(attempt).order(order).payloadSha256(command.payloadSha256())
                .status(PaymentEventStatus.PROCESSED).receivedAt(LocalDateTime.now())
                .processedAt(LocalDateTime.now()).build());
        return ProviderEventResult.APPLIED;
    }

    private String nextInvoiceCode() {
        invoiceRepository.lockInvoiceCodeGeneration(0x4641534541524348L);
        String dateStr = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd"));
        String prefix = "HD-" + dateStr + "-";
        long countToday = invoiceRepository.countByInvoiceCodeStartingWith(prefix) + 1;
        String invoiceCode = String.format("%s%03d", prefix, countToday);
        while (invoiceRepository.existsByInvoiceCode(invoiceCode)) {
            countToday++;
            invoiceCode = String.format("%s%03d", prefix, countToday);
        }
        return invoiceCode;
    }

    private BigDecimal totalActualPaid(Invoice invoice) {
        return invoice.getTotalActualPaid() == null ? BigDecimal.ZERO : invoice.getTotalActualPaid();
    }

    private void markReview(PaymentAttempt attempt, PaymentEventCommand command, String reason) {
        attempt.setStatus(PaymentAttemptStatus.REVIEW_REQUIRED);
        attempt.setUpdatedAt(LocalDateTime.now());
        attemptRepository.save(attempt);
        eventRepository.save(PaymentEvent.builder()
                .provider(command.provider()).providerEventId(command.providerEventId())
                .attempt(attempt).order(attempt.getOrder()).payloadSha256(command.payloadSha256())
                .status(PaymentEventStatus.REVIEW_REQUIRED).receivedAt(LocalDateTime.now())
                .processedAt(LocalDateTime.now()).errorCode(reason).build());
    }
    private Customer currentCustomer() {
        String username = SecurityUtils.getCurrentUsername().orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        return userRepository.findByAccount_Username(username)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
    }

    private PaymentAttemptRes response(PaymentAttempt attempt) {
        Long orderId = attempt.getOrder() != null ? attempt.getOrder().getId() : null;
        Long quoteId = attempt.getSourcingQuote() != null ? attempt.getSourcingQuote().getId() : null;
        Long requestId = attempt.getSourcingQuote() != null && attempt.getSourcingQuote().getRequest() != null
                ? attempt.getSourcingQuote().getRequest().getId() : null;
        String requestCode = attempt.getSourcingQuote() != null && attempt.getSourcingQuote().getRequest() != null
                ? attempt.getSourcingQuote().getRequest().getRequestCode() : null;
        return PaymentAttemptRes.builder()
                .id(attempt.getId())
                .orderId(orderId)
                .purpose(attempt.getPaymentPurpose() != null ? attempt.getPaymentPurpose() : PaymentPurpose.ORDER)
                .sourcingQuoteId(quoteId)
                .sourcingRequestId(requestId)
                .sourcingRequestCode(requestCode)
                .provider(attempt.getProvider())
                .status(attempt.getStatus())
                .amount(attempt.getAmount())
                .currency(attempt.getCurrency())
                .providerReference(attempt.getProviderReference())
                .checkoutUrl(attempt.getProviderCheckoutUrl())
                .createdAt(attempt.getCreatedAt())
                .expiresAt(attempt.getExpiresAt())
                .build();
    }
}
