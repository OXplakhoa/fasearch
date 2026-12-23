package com.springboot.fasearch.modules.sourcing.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.common.util.VatMath;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.entity.CheckoutPaymentMode;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory;
import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.dto.response.PaymentAttemptRes;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.entity.Payment;
import com.springboot.fasearch.modules.payment.entity.PaymentAttempt;
import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentEvent;
import com.springboot.fasearch.modules.payment.entity.PaymentEventStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentMethod;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.PaymentPurpose;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentEventRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentMethodRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentRepository;
import com.springboot.fasearch.modules.payment.service.IdempotencyKeys;
import com.springboot.fasearch.modules.sourcing.entity.AppSetting;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuote;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequest;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.repository.AppSettingRepository;
import com.springboot.fasearch.modules.sourcing.repository.SourcingQuoteRepository;
import com.springboot.fasearch.modules.sourcing.repository.SourcingRequestRepository;
import com.springboot.fasearch.modules.user.entity.Customer;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SourcingDepositService {

    public static final String DEPOSIT_PERCENT_KEY = "sourcing.deposit_percent";
    public static final int DEFAULT_DEPOSIT_PERCENT = 50;
    /** Smallest Stripe charge we accept (also the smallest Quote price, so a full-price deposit stays chargeable). */
    public static final BigDecimal MIN_DEPOSIT_VND = new BigDecimal("20000");
    public static final BigDecimal MAX_PRICE_VND = new BigDecimal("999999999999");
    /** Stripe Checkout needs expires_at between 30 min and 24 h by Stripe's clock; the margins cover latency and clock skew. */
    public static final long MIN_SESSION_MINUTES = 31;
    public static final long MAX_SESSION_MINUTES = 24 * 60 - 5;
    private static final String RETRY_MARKER = "~r";
    private static final int MAX_BASE_KEY_LENGTH = 90;

    private final AppSettingRepository appSettingRepository;
    private final SourcingRequestRepository requestRepository;
    private final SourcingQuoteRepository quoteRepository;
    private final PaymentAttemptRepository attemptRepository;
    private final PaymentEventRepository eventRepository;
    private final OrderRepository orderRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentMethodRepository paymentMethodRepository;
    private final PaymentRepository paymentRepository;
    private final OrderStatusHistory statusHistory;

    @Transactional(readOnly = true)
    public int getDepositPercent() {
        return appSettingRepository.findById(DEPOSIT_PERCENT_KEY)
                .map(AppSetting::getSettingValue)
                .map(SourcingDepositService::parsePercent)
                .orElse(DEFAULT_DEPOSIT_PERCENT);
    }

    @Transactional
    public int updateDepositPercent(int depositPercent, Long actorAccountId) {
        if (depositPercent < 1 || depositPercent > 100) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tỷ lệ đặt cọc phải từ 1% đến 100%.");
        }
        AppSetting setting = appSettingRepository.findById(DEPOSIT_PERCENT_KEY)
                .orElseGet(() -> AppSetting.builder().settingKey(DEPOSIT_PERCENT_KEY).build());
        setting.setSettingValue(Integer.toString(depositPercent));
        setting.setUpdatedByAccountId(actorAccountId);
        setting.setUpdatedAt(Instant.now());
        appSettingRepository.save(setting);
        return depositPercent;
    }

    public static BigDecimal computeDepositAmount(BigDecimal priceVnd, int depositPercent) {
        if (priceVnd == null || priceVnd.compareTo(MIN_DEPOSIT_VND) < 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giá báo phải tối thiểu 20.000đ.");
        }
        if (priceVnd.compareTo(MAX_PRICE_VND) > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giá báo vượt mức tối đa cho phép.");
        }
        int pct = (depositPercent >= 1 && depositPercent <= 100) ? depositPercent : DEFAULT_DEPOSIT_PERCENT;
        BigDecimal deposit = priceVnd.multiply(BigDecimal.valueOf(pct))
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP)
                .setScale(2, RoundingMode.UNNECESSARY);
        if (deposit.compareTo(MIN_DEPOSIT_VND) < 0) {
            deposit = MIN_DEPOSIT_VND.setScale(2, RoundingMode.UNNECESSARY);
        }
        if (deposit.compareTo(priceVnd) > 0) {
            deposit = priceVnd.setScale(0, RoundingMode.HALF_UP).setScale(2, RoundingMode.UNNECESSARY);
        }
        return deposit;
    }

    @Transactional
    public PaymentAttemptRes createOrReuseDepositAttempt(
            Customer customer, Long requestId, Long quoteId, String rawIdempotencyKey) {
        SourcingRequest request = requestRepository.findOwnedByIdForUpdate(requestId, customer.getId())
                .orElseThrow(() -> new AppException(requestRepository.existsById(requestId)
                        ? ErrorCode.FORBIDDEN : ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        SourcingQuote quote = quoteRepository.findByIdForUpdate(quoteId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy báo giá."));
        if (!quote.getRequest().getId().equals(request.getId())) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Báo giá không thuộc yêu cầu này.");
        }
        Instant now = Instant.now();
        if (quote.getStatus() == SourcingQuoteStatus.EXPIRED
                || request.getStatus() == SourcingRequestStatus.EXPIRED
                || (quote.getExpiresAt() != null && !quote.getExpiresAt().isAfter(now))) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Báo giá đã hết hạn hiệu lực.");
        }
        if (request.getStatus() != SourcingRequestStatus.QUOTED || quote.getStatus() != SourcingQuoteStatus.SENT) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể chấp nhận báo giá đang gửi mới nhất.");
        }
        List<SourcingQuote> sentQuotes = quoteRepository.findByRequestIdAndStatusForUpdate(
                request.getId(), SourcingQuoteStatus.SENT);
        if (sentQuotes.isEmpty() || !sentQuotes.getFirst().getId().equals(quote.getId())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể chấp nhận báo giá mới nhất.");
        }
        if (orderRepository.existsBySourcingRequestId(request.getId())
                || orderRepository.existsBySourcingQuoteId(quote.getId())) {
            throw new AppException(ErrorCode.ORDER_ALREADY_PAID, "Yêu cầu tìm hàng này đã tạo đơn.");
        }
        Instant latestSessionEnd = quote.getExpiresAt();
        if (latestSessionEnd != null
                && latestSessionEnd.isBefore(now.plus(MIN_SESSION_MINUTES, java.time.temporal.ChronoUnit.MINUTES))) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Báo giá sắp hết hạn, không thể bắt đầu thanh toán đặt cọc.");
        }
        Instant sessionEnd = now.plus(MAX_SESSION_MINUTES, java.time.temporal.ChronoUnit.MINUTES);
        if (latestSessionEnd != null && latestSessionEnd.isBefore(sessionEnd)) {
            sessionEnd = latestSessionEnd;
        }

        String rawKey = (rawIdempotencyKey == null || rawIdempotencyKey.isBlank())
                ? "sourcing-deposit-quote-" + quote.getId()
                : rawIdempotencyKey.strip();
        if (rawKey.length() > 100) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Khóa idempotency tối đa 100 ký tự.");
        }
        String key = IdempotencyKeys.scope(customer.getId(), "SOURCING_DEPOSIT", rawKey);

        PaymentAttempt latest = resolveLatest(quote, key);
        if (latest != null && isStaleOpen(latest)) {
            // The Stripe session ended on its own (expires_at) and no result ever arrived.
            latest.setStatus(PaymentAttemptStatus.EXPIRED);
            latest.setUpdatedAt(LocalDateTime.now());
            attemptRepository.save(latest);
        }
        if (latest != null && !isRetryable(latest.getStatus())) {
            return toRes(latest, request);
        }

        // Only an unresolved charge on THIS quote blocks a new attempt (other quotes were superseded and their
        // sessions expired; their paid-but-unsettled attempts are handled by the refund path).
        for (PaymentAttempt previous : attemptRepository.findBySourcingQuote_Id(quote.getId())) {
            if (isStaleOpen(previous)) {
                previous.setStatus(PaymentAttemptStatus.EXPIRED);
                previous.setUpdatedAt(LocalDateTime.now());
                attemptRepository.save(previous);
            } else if (!isRetryable(previous.getStatus())) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Đã có lượt thanh toán tiền cọc đang mở cho báo giá này.");
            }
        }

        String attemptKey;
        if (latest == null) {
            attemptKey = key;
        } else {
            String prefix = retryPrefix(key);
            long sequence = attemptRepository.countByProviderAndSourcingQuote_IdAndIdempotencyKeyStartingWith(
                    PaymentProvider.STRIPE, quote.getId(), prefix) + 1;
            attemptKey = prefix + sequence;
            while (attemptRepository.findByProviderAndIdempotencyKey(PaymentProvider.STRIPE, attemptKey).isPresent()) {
                sequence++;
                attemptKey = prefix + sequence;
            }
        }

        PaymentAttempt created = attemptRepository.save(PaymentAttempt.builder()
                .order(null)
                .paymentPurpose(PaymentPurpose.SOURCING_DEPOSIT)
                .sourcingQuote(quote)
                .provider(PaymentProvider.STRIPE)
                .amount(quote.getDepositAmountVnd())
                .currency("VND")
                .status(PaymentAttemptStatus.CREATED)
                .idempotencyKey(attemptKey)
                .providerReference("SKELETON-" + UUID.randomUUID())
                .expiresAt(LocalDateTime.ofInstant(sessionEnd, java.time.ZoneId.systemDefault()))
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build());
        return toRes(created, request);
    }

    /**
     * Settle a verified Stripe deposit payment for a Sourcing Quote inside the webhook transaction.
     * Returns an optional review reason if the attempt cannot be settled cleanly (caller moves it to REVIEW_REQUIRED).
     */
    @Transactional
    public Optional<String> settleDepositSuccess(
            PaymentAttempt attempt, PaymentEventCommand command, Supplier<String> invoiceCodeSupplier) {
        if (attempt.getSourcingQuote() == null) {
            return Optional.of("missing sourcing quote reference on deposit attempt");
        }
        // Lock order everywhere: request first, then quote.
        SourcingRequest request = requestRepository.findByIdForUpdate(attempt.getSourcingQuote().getRequest().getId())
                .orElse(null);
        if (request == null) {
            return Optional.of("sourcing request no longer exists");
        }
        SourcingQuote quote = quoteRepository.findByIdForUpdate(attempt.getSourcingQuote().getId())
                .orElse(null);
        if (quote == null) {
            return Optional.of("sourcing quote no longer exists");
        }
        if (attempt.getStatus() == PaymentAttemptStatus.CANCELLED
                || attempt.getStatus() == PaymentAttemptStatus.EXPIRED) {
            return Optional.of("late provider success after cancel/expiry; manual review required");
        }
        // Expiry is judged by when the customer could pay (the attempt's own creation time, and its session
        // never outlives the quote), not by when the webhook happens to arrive.
        Instant attemptCreated = attempt.getCreatedAt() == null ? Instant.now()
                : attempt.getCreatedAt().atZone(java.time.ZoneId.systemDefault()).toInstant();
        boolean quoteStillOpen = quote.getStatus() == SourcingQuoteStatus.SENT
                && request.getStatus() == SourcingRequestStatus.QUOTED;
        boolean expiredAfterPayment = quote.getStatus() == SourcingQuoteStatus.EXPIRED
                && request.getStatus() == SourcingRequestStatus.EXPIRED
                && quote.getExpiresAt() != null && !quote.getExpiresAt().isBefore(attemptCreated);
        if (!quoteStillOpen && !expiredAfterPayment) {
            return Optional.of("sourcing request or quote stage does not allow deposit settlement");
        }
        Instant now = Instant.now();
        if (quote.getExpiresAt() != null && quote.getExpiresAt().isBefore(attemptCreated)) {
            return Optional.of("sourcing quote expired before the deposit attempt started");
        }
        if (orderRepository.existsBySourcingRequestId(request.getId())
                || orderRepository.existsBySourcingQuoteId(quote.getId())) {
            return Optional.of("an order already exists for this sourcing request");
        }
        if (quote.getDepositAmountVnd() == null || quote.getDepositAmountVnd().signum() <= 0
                || attempt.getAmount() == null
                || attempt.getAmount().compareTo(quote.getDepositAmountVnd()) != 0) {
            return Optional.of("provider amount no longer matches the quote deposit");
        }

        PaymentMethod stripeMethod = paymentMethodRepository.findByTypeAndStatus(PaymentMethodType.STRIPE, "ACTIVE")
                .orElseThrow(() -> new AppException(ErrorCode.PAYMENT_PROVIDER_NOT_CONFIGURED));

        BigDecimal totalPrice = quote.getPriceVnd().setScale(2, RoundingMode.HALF_UP);
        BigDecimal depositPaid = quote.getDepositAmountVnd().setScale(2, RoundingMode.HALF_UP);
        BigDecimal remainingCod = totalPrice.subtract(depositPaid).setScale(2, RoundingMode.HALF_UP);
        if (remainingCod.signum() < 0) {
            return Optional.of("deposit exceeds quote price");
        }

        String primaryQuotePhoto = quote.getPhotos() != null && !quote.getPhotos().isEmpty()
                ? quote.getPhotos().getFirst().getImageUrl()
                : null;
        String itemName = truncate(request.getDescription(), 255);
        Order order = Order.builder()
                .orderCode(generateOrderCode())
                .customer(request.getCustomer())
                .employee(null)
                .status(OrderStatus.CONFIRMED)
                .checkoutPaymentMode(remainingCod.signum() > 0 ? CheckoutPaymentMode.COD : CheckoutPaymentMode.STRIPE)
                .deliveryAddress(request.getCustomer() != null ? request.getCustomer().getAddress() : null)
                .shippingFee(BigDecimal.ZERO)
                .discountAmount(BigDecimal.ZERO)
                .totalAmount(totalPrice)
                .depositPaidAmount(depositPaid)
                .remainingCodAmount(remainingCod)
                .sourcingRequestId(request.getId())
                .sourcingQuoteId(quote.getId())
                .sourcingItemName(itemName)
                .sourcingItemImage(primaryQuotePhoto)
                .sourcingChosenColor(quote.getChosenColor())
                .sourcingChosenSize(quote.getChosenSize())
                .note("Đơn tìm hàng " + request.getRequestCode() + " (Báo giá #" + quote.getVersionNo() + ")")
                .build();
        Order savedOrder = orderRepository.save(order);
        statusHistory.record(savedOrder.getId(), OrderStatus.CONFIRMED, null,
                "Đã thanh toán đặt cọc " + request.getRequestCode());

        String invoiceCode = invoiceCodeSupplier.get();
        Invoice invoice = Invoice.builder()
                .invoiceCode(invoiceCode)
                .order(savedOrder)
                .employee(null)
                .paymentMethodCode(stripeMethod.getType())
                .vatAmount(VatMath.includedIn(depositPaid))
                .totalActualPaid(depositPaid)
                .cashReceived(depositPaid)
                .cashChange(BigDecimal.ZERO)
                .status(remainingCod.signum() == 0 ? PaymentStatus.PAID : PaymentStatus.PENDING)
                .note("Đặt cọc tìm hàng " + request.getRequestCode() + " · " + attempt.getProviderReference())
                .build();
        invoice = invoiceRepository.save(invoice);

        Payment payment = Payment.builder()
                .invoice(invoice)
                .paymentMethod(stripeMethod)
                .amount(depositPaid)
                .transactionCode("PROV-" + attempt.getId() + "-" + command.providerEventId())
                .status(PaymentStatus.PAID)
                .note(invoice.getNote())
                .build();
        paymentRepository.save(payment);

        quote.setStatus(SourcingQuoteStatus.ACCEPTED);
        quote.setAcceptedAt(now);
        quote.setUpdatedAt(now);
        quoteRepository.save(quote);

        request.setStatus(SourcingRequestStatus.ACCEPTED);
        request.setUpdatedAt(now);
        requestRepository.save(request);

        attempt.setOrder(savedOrder);
        attempt.setStatus(PaymentAttemptStatus.SETTLED);
        attempt.setUpdatedAt(LocalDateTime.now());
        attemptRepository.save(attempt);

        eventRepository.save(PaymentEvent.builder()
                .provider(command.provider())
                .providerEventId(command.providerEventId())
                .attempt(attempt)
                .order(savedOrder)
                .payloadSha256(command.payloadSha256())
                .status(PaymentEventStatus.PROCESSED)
                .receivedAt(LocalDateTime.now())
                .processedAt(LocalDateTime.now())
                .build());
        return Optional.empty();
    }

    private PaymentAttempt resolveLatest(SourcingQuote quote, String key) {
        PaymentAttempt existing = attemptRepository.findByProviderAndIdempotencyKey(PaymentProvider.STRIPE, key)
                .orElse(null);
        if (existing == null) {
            return null;
        }
        if (existing.getPaymentPurpose() != PaymentPurpose.SOURCING_DEPOSIT
                || existing.getSourcingQuote() == null
                || !existing.getSourcingQuote().getId().equals(quote.getId())) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Khóa thanh toán đã thuộc về giao dịch khác.");
        }
        return attemptRepository
                .findFirstByProviderAndSourcingQuote_IdAndIdempotencyKeyStartingWithOrderByIdDesc(
                        PaymentProvider.STRIPE, quote.getId(), retryPrefix(key))
                .orElse(existing);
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

    /** Open attempt whose Stripe session ended more than 10 minutes ago (webhook delay margin). */
    private static boolean isStaleOpen(PaymentAttempt attempt) {
        return (attempt.getStatus() == PaymentAttemptStatus.CREATED || attempt.getStatus() == PaymentAttemptStatus.PENDING)
                && attempt.getExpiresAt() != null
                && attempt.getExpiresAt().plusMinutes(10).isBefore(LocalDateTime.now());
    }

    private static boolean isRetryable(PaymentAttemptStatus status) {
        return status == PaymentAttemptStatus.REFUNDED
                || status == PaymentAttemptStatus.FAILED
                || status == PaymentAttemptStatus.CANCELLED
                || status == PaymentAttemptStatus.EXPIRED;
    }

    private static String retryPrefix(String key) {
        String base = key.length() > MAX_BASE_KEY_LENGTH ? key.substring(0, MAX_BASE_KEY_LENGTH) : key;
        return base + RETRY_MARKER;
    }

    private static int parsePercent(String raw) {
        if (raw == null || raw.isBlank()) {
            return DEFAULT_DEPOSIT_PERCENT;
        }
        try {
            int parsed = Integer.parseInt(raw.trim());
            return (parsed >= 1 && parsed <= 100) ? parsed : DEFAULT_DEPOSIT_PERCENT;
        } catch (NumberFormatException e) {
            return DEFAULT_DEPOSIT_PERCENT;
        }
    }

    private static String truncate(String raw, int maxLen) {
        if (raw == null) return "Sản phẩm tìm hộ";
        String trimmed = raw.trim();
        return trimmed.length() <= maxLen ? trimmed : trimmed.substring(0, maxLen - 1) + "…";
    }

    private static PaymentAttemptRes toRes(PaymentAttempt attempt, SourcingRequest request) {
        return PaymentAttemptRes.builder()
                .id(attempt.getId())
                .orderId(attempt.getOrder() != null ? attempt.getOrder().getId() : null)
                .purpose(attempt.getPaymentPurpose())
                .sourcingQuoteId(attempt.getSourcingQuote() != null ? attempt.getSourcingQuote().getId() : null)
                .sourcingRequestId(request.getId())
                .sourcingRequestCode(request.getRequestCode())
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
