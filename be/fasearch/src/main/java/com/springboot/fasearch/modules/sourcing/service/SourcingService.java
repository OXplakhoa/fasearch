package com.springboot.fasearch.modules.sourcing.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.dto.response.PaymentAttemptRes;
import com.springboot.fasearch.modules.payment.dto.response.ProviderCheckoutRes;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentAttemptService;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;
import com.springboot.fasearch.modules.sale.dto.SaleView;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.sourcing.dto.CropRectDto;
import com.springboot.fasearch.modules.sourcing.dto.SourcingCloseReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingDepositAcceptReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingMessageCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingPhotoInput;
import com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteDeclineReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteDraftReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingRequestCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingLinkedOrderRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingLookalikeRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingMessageRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingPhotoRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingQuoteRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingRequestDetailRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingRequestSummaryRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingSettingsRes;
import com.springboot.fasearch.modules.sourcing.entity.SourcingLookalike;
import com.springboot.fasearch.modules.sourcing.entity.SourcingMessage;
import com.springboot.fasearch.modules.sourcing.entity.SourcingMessagePhoto;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuote;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuotePhoto;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequest;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestPhoto;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingSenderRole;
import com.springboot.fasearch.modules.sourcing.repository.SourcingLookalikeRepository;
import com.springboot.fasearch.modules.sourcing.repository.SourcingMessageRepository;
import com.springboot.fasearch.modules.sourcing.repository.SourcingQuoteRepository;
import com.springboot.fasearch.modules.sourcing.repository.SourcingRequestRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.PageResponse;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SourcingService {

    private final SourcingRequestRepository requestRepository;
    private final SourcingLookalikeRepository lookalikeRepository;
    private final SourcingMessageRepository messageRepository;
    private final SourcingQuoteRepository quoteRepository;
    private final UserRepository userRepository;
    private final AccountRepository accountRepository;
    private final OrderRepository orderRepository;
    private final InvoiceRepository invoiceRepository;
    private final SalePricingService salePricing;
    private final SourcingImageService imageService;
    private final SourcingLookalikeService lookalikeService;
    private final SourcingEmailService emailService;
    private final SourcingDepositService depositService;
    private final PaymentAttemptService paymentAttemptService;
    private final StripeCheckoutService stripeCheckoutService;
    private final com.springboot.fasearch.modules.payment.service.impl.CancelledOrderStripeExpiry sessionExpiry;

    @Transactional
    public SourcingRequestDetailRes createRequest(SourcingRequestCreateReq req) {
        Customer customer = currentCustomer();
        String description = req.getDescription() == null ? "" : req.getDescription().trim();
        if (description.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng nhập mô tả món đồ bạn muốn tìm.");
        }
        String contactEmail = trimToNull(req.getContactEmail());
        if (contactEmail == null && customer.getAccount() != null) {
            contactEmail = trimToNull(customer.getAccount().getEmail());
        }
        String contactPhone = trimToNull(req.getContactPhone());
        if (contactPhone == null) {
            contactPhone = trimToNull(customer.getPhoneNumber());
        }
        BigDecimal budget = req.getBudgetVnd() == null ? null : req.getBudgetVnd().setScale(2, RoundingMode.HALF_UP);

        SourcingRequest request = SourcingRequest.builder()
                .requestCode(generateRequestCode())
                .customer(customer)
                .status(SourcingRequestStatus.OPEN)
                .description(description)
                .sizeWish(trimToNull(req.getSizeWish()))
                .colorWish(trimToNull(req.getColorWish()))
                .budgetVnd(budget)
                .contactEmail(contactEmail)
                .contactPhone(contactPhone)
                .sourceProductId(req.getSourceProductId())
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();

        List<SourcingPhotoInput> photoInputs = req.getPhotos() == null ? List.of() : req.getPhotos();
        SourcingImageService.CroppedResult firstCropped = null;
        int sortOrder = 0;
        for (SourcingPhotoInput input : photoInputs) {
            String validUrl = imageService.validateOwnedOrStoredImageUrl(input.imageUrl());
            CropRectDto crop = validateCrop(input.crop());
            String croppedUrl = null;
            if (sortOrder == 0) {
                firstCropped = imageService.createCroppedCopy(validUrl, crop);
                croppedUrl = firstCropped.croppedImageUrl();
            } else if (crop != null) {
                croppedUrl = imageService.createCroppedCopy(validUrl, crop).croppedImageUrl();
            }
            request.getPhotos().add(SourcingRequestPhoto.builder()
                    .request(request)
                    .imageUrl(validUrl)
                    .croppedImageUrl(croppedUrl)
                    .cropX(crop == null ? null : crop.x())
                    .cropY(crop == null ? null : crop.y())
                    .cropWidth(crop == null ? null : crop.width())
                    .cropHeight(crop == null ? null : crop.height())
                    .sortOrder(sortOrder++)
                    .build());
        }

        SourcingRequest saved = requestRepository.save(request);
        if (firstCropped != null) {
            lookalikeService.populateLookalikes(
                    saved, firstCropped.croppedBytes(), firstCropped.fileName(), firstCropped.contentType());
        }
        return buildDetail(saved, false);
    }

    @Transactional(readOnly = true)
    public PageResponse<SourcingRequestSummaryRes> listCustomerRequests(
            SourcingRequestStatus status, int page, int size) {
        Customer customer = currentCustomer();
        Pageable pageable = PageRequest.of(Math.max(0, page), clampSize(size),
                Sort.by(Sort.Direction.DESC, "createdAt", "id"));
        Page<SourcingRequest> result = status == null
                ? requestRepository.findByCustomer_IdOrderByCreatedAtDescIdDesc(customer.getId(), pageable)
                : requestRepository.findByCustomer_IdAndStatusOrderByCreatedAtDescIdDesc(customer.getId(), status, pageable);
        return toSummaryPage(result, false);
    }

    @Transactional
    public SourcingRequestDetailRes getCustomerRequest(Long id) {
        Customer customer = currentCustomer();
        SourcingRequest request = requestRepository.findByIdAndCustomer_Id(id, customer.getId())
                .orElseThrow(() -> new AppException(requestRepository.existsById(id)
                        ? ErrorCode.FORBIDDEN : ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        expireIfDue(request);
        return buildDetail(request, false);
    }

    @Transactional
    public SourcingMessageRes postCustomerMessage(Long id, SourcingMessageCreateReq req) {
        Customer customer = currentCustomer();
        SourcingRequest request = requestRepository.findOwnedByIdForUpdate(id, customer.getId())
                .orElseThrow(() -> new AppException(requestRepository.existsById(id)
                        ? ErrorCode.FORBIDDEN : ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        if (request.getStatus() == SourcingRequestStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Yêu cầu tìm hàng đã đóng, không thể gửi thêm tin nhắn.");
        }
        SourcingMessage saved = saveMessage(
                request, SourcingSenderRole.CUSTOMER, currentAccountId(), customerFullName(customer), req);
        emailService.notifyThreadMessage(request, SourcingSenderRole.CUSTOMER, saved.getBody());
        return toMessageRes(saved);
    }

    @Transactional
    public SourcingRequestDetailRes cancelByCustomer(Long id, SourcingCloseReq req) {
        Customer customer = currentCustomer();
        SourcingRequest request = requestRepository.findOwnedByIdForUpdate(id, customer.getId())
                .orElseThrow(() -> new AppException(requestRepository.existsById(id)
                        ? ErrorCode.FORBIDDEN : ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        if (request.getStatus() != SourcingRequestStatus.OPEN
                && request.getStatus() != SourcingRequestStatus.QUOTED
                && request.getStatus() != SourcingRequestStatus.EXPIRED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể hủy yêu cầu ở trạng thái hiện tại.");
        }
        closeOpenQuotes(request.getId());
        Instant now = Instant.now();
        request.setStatus(SourcingRequestStatus.CLOSED);
        request.setClosedByRole("CUSTOMER");
        request.setClosedByAccountId(currentAccountId());
        request.setCloseReason(req == null ? null : trimToNull(req.getReason()));
        request.setClosedAt(now);
        request.setUpdatedAt(now);
        return buildDetail(requestRepository.save(request), false);
    }

    public ProviderCheckoutRes acceptQuoteAndStartDeposit(Long requestId, Long quoteId, SourcingDepositAcceptReq req) {
        Customer customer = currentCustomer();
        String key = req == null ? null : req.getIdempotencyKey();
        PaymentAttemptRes attempt = depositService.createOrReuseDepositAttempt(customer, requestId, quoteId, key);
        if (attempt.getCheckoutUrl() != null && !attempt.getCheckoutUrl().isBlank()) {
            return ProviderCheckoutRes.builder()
                    .attemptId(attempt.getId())
                    .checkoutUrl(attempt.getCheckoutUrl())
                    .build();
        }
        StripeCheckoutService.StripeSession session = stripeCheckoutService.createSession(attempt);
        PaymentAttemptRes attached = paymentAttemptService.attachProviderSession(
                attempt.getId(), session.id(), session.url());
        String checkoutUrl = attached != null && attached.getCheckoutUrl() != null
                ? attached.getCheckoutUrl() : session.url();
        return ProviderCheckoutRes.builder()
                .attemptId(attempt.getId())
                .checkoutUrl(checkoutUrl)
                .build();
    }

    @Transactional
    public SourcingRequestDetailRes declineQuote(Long requestId, Long quoteId, SourcingQuoteDeclineReq req) {
        Customer customer = currentCustomer();
        SourcingRequest request = requestRepository.findOwnedByIdForUpdate(requestId, customer.getId())
                .orElseThrow(() -> new AppException(requestRepository.existsById(requestId)
                        ? ErrorCode.FORBIDDEN : ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        SourcingQuote quote = quoteRepository.findByIdForUpdate(quoteId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy báo giá."));
        if (!quote.getRequest().getId().equals(request.getId())) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Báo giá không thuộc yêu cầu này.");
        }
        if (request.getStatus() != SourcingRequestStatus.QUOTED || quote.getStatus() != SourcingQuoteStatus.SENT) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể từ chối báo giá đang gửi.");
        }
        Instant now = Instant.now();
        if (quote.getExpiresAt() != null && !quote.getExpiresAt().isAfter(now)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Báo giá đã hết hạn hiệu lực.");
        }
        quote.setStatus(SourcingQuoteStatus.DECLINED);
        quote.setDeclinedAt(now);
        quote.setDeclineReason(req == null ? null : trimToNull(req.getReason()));
        quote.setUpdatedAt(now);
        quoteRepository.save(quote);
        expireSessionsAfterCommit(List.of(quote.getId()));

        request.setStatus(SourcingRequestStatus.OPEN);
        request.setUpdatedAt(now);
        return buildDetail(requestRepository.save(request), false);
    }

    // ---- Staff / Owner operations ----

    @Transactional(readOnly = true)
    public PageResponse<SourcingRequestSummaryRes> listAdminRequests(
            SourcingRequestStatus status, String keyword, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(0, page), clampSize(size));
        Page<SourcingRequest> result = requestRepository.searchAdmin(
                status, keyword == null ? null : keyword.trim(), pageable);
        return toSummaryPage(result, true);
    }

    @Transactional
    public SourcingRequestDetailRes getAdminRequest(Long id) {
        SourcingRequest request = requestRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        expireIfDue(request);
        return buildDetail(request, true);
    }

    @Transactional
    public SourcingMessageRes postStaffMessage(Long id, SourcingMessageCreateReq req) {
        SourcingRequest request = requestRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        if (request.getStatus() == SourcingRequestStatus.CLOSED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Yêu cầu tìm hàng đã đóng, không thể gửi thêm tin nhắn.");
        }
        String senderName = SecurityUtils.getCurrentUsername().orElse("Nhân viên");
        SourcingMessage saved = saveMessage(
                request, SourcingSenderRole.STAFF, currentAccountId(), senderName, req);
        emailService.notifyThreadMessage(request, SourcingSenderRole.STAFF, saved.getBody());
        return toMessageRes(saved);
    }

    @Transactional
    public SourcingRequestDetailRes closeByStaff(Long id, SourcingCloseReq req) {
        SourcingRequest request = requestRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        if (request.getStatus() != SourcingRequestStatus.OPEN
                && request.getStatus() != SourcingRequestStatus.QUOTED
                && request.getStatus() != SourcingRequestStatus.EXPIRED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể đóng yêu cầu đã đặt cọc hoặc đã đóng.");
        }
        closeOpenQuotes(request.getId());
        Instant now = Instant.now();
        request.setStatus(SourcingRequestStatus.CLOSED);
        request.setClosedByRole("STAFF");
        request.setClosedByAccountId(currentAccountId());
        request.setCloseReason(req == null ? null : trimToNull(req.getReason()));
        request.setClosedAt(now);
        request.setUpdatedAt(now);
        return buildDetail(requestRepository.save(request), true);
    }

    @Transactional
    public SourcingRequestDetailRes markOrdered(Long id) {
        SourcingRequest request = requestRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        if (request.getStatus() != SourcingRequestStatus.ACCEPTED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể đánh dấu đã đặt hàng sau khi khách đã đặt cọc.");
        }
        Instant now = Instant.now();
        request.setStatus(SourcingRequestStatus.ORDERED);
        request.setOrderedByAccountId(currentAccountId());
        request.setOrderedAt(now);
        request.setUpdatedAt(now);
        return buildDetail(requestRepository.save(request), true);
    }

    @Transactional
    public SourcingQuoteRes draftQuote(Long requestId, SourcingQuoteDraftReq req) {
        SourcingRequest request = requestRepository.findByIdForUpdate(requestId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        if (request.getStatus() != SourcingRequestStatus.OPEN
                && request.getStatus() != SourcingRequestStatus.QUOTED
                && request.getStatus() != SourcingRequestStatus.EXPIRED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể tạo báo giá cho yêu cầu ở trạng thái hiện tại.");
        }
        BigDecimal price = normalizeVndPrice(req.getPriceVnd());
        int validityDays = req.getValidityDays() == null ? 3 : req.getValidityDays();
        int depositPct = depositService.getDepositPercent();
        BigDecimal depositAmount = SourcingDepositService.computeDepositAmount(price, depositPct);
        int nextVersion = quoteRepository.findMaxVersionNo(request.getId()) + 1;

        SourcingQuote quote = SourcingQuote.builder()
                .request(request)
                .versionNo(nextVersion)
                .status(SourcingQuoteStatus.DRAFT)
                .priceVnd(price)
                .leadTimeDays(req.getLeadTimeDays())
                .validityDays(validityDays)
                .chosenSize(trimToNull(req.getChosenSize()))
                .chosenColor(trimToNull(req.getChosenColor()))
                .note(trimToNull(req.getNote()))
                .depositPercent(depositPct)
                .depositAmountVnd(depositAmount)
                .draftRevision(1)
                .draftedByAccountId(currentAccountId())
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();
        attachSupplierPhotos(quote, req.getSupplierPhotos());
        SourcingQuote saved = quoteRepository.save(quote);
        return toQuoteRes(saved, false);
    }

    @Transactional
    public SourcingQuoteRes updateDraftQuote(Long quoteId, SourcingQuoteDraftReq req) {
        SourcingQuote quote = quoteRepository.findByIdForUpdate(quoteId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy báo giá."));
        if (quote.getStatus() != SourcingQuoteStatus.DRAFT) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể chỉnh sửa báo giá ở trạng thái nháp.");
        }
        BigDecimal price = normalizeVndPrice(req.getPriceVnd());
        int validityDays = req.getValidityDays() == null ? 3 : req.getValidityDays();
        int depositPct = depositService.getDepositPercent();
        BigDecimal depositAmount = SourcingDepositService.computeDepositAmount(price, depositPct);

        quote.setPriceVnd(price);
        quote.setLeadTimeDays(req.getLeadTimeDays());
        quote.setValidityDays(validityDays);
        quote.setChosenSize(trimToNull(req.getChosenSize()));
        quote.setChosenColor(trimToNull(req.getChosenColor()));
        quote.setNote(trimToNull(req.getNote()));
        quote.setDepositPercent(depositPct);
        quote.setDepositAmountVnd(depositAmount);
        quote.setDraftRevision(quote.getDraftRevision() + 1);
        quote.setUpdatedAt(Instant.now());
        quote.getPhotos().clear();
        quoteRepository.flush();
        attachSupplierPhotos(quote, req.getSupplierPhotos());
        return toQuoteRes(quoteRepository.save(quote), false);
    }

    @Transactional
    public SourcingQuoteRes approveQuote(Long quoteId, Integer expectedRevision) {
        // Lock order everywhere: request first, then quote.
        Long requestId = quoteRepository.findById(quoteId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy báo giá."))
                .getRequest().getId();
        SourcingRequest request = requestRepository.findByIdForUpdate(requestId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu tìm hàng."));
        SourcingQuote quote = quoteRepository.findByIdForUpdate(quoteId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy báo giá."));
        if (quote.getStatus() != SourcingQuoteStatus.DRAFT) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ có thể duyệt báo giá đang ở trạng thái nháp.");
        }
        if (request.getStatus() != SourcingRequestStatus.OPEN
                && request.getStatus() != SourcingRequestStatus.QUOTED
                && request.getStatus() != SourcingRequestStatus.EXPIRED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Yêu cầu không ở trạng thái có thể gửi báo giá.");
        }
        if (expectedRevision == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thiếu phiên bản nháp báo giá cần duyệt.");
        }
        if (expectedRevision != quote.getDraftRevision()) {
            throw new AppException(ErrorCode.DATA_CONFLICT,
                    "Báo giá đã được chỉnh sửa sau khi bạn xem. Vui lòng tải lại và duyệt lại.");
        }
        if (quote.getPhotos() == null || quote.getPhotos().isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Báo giá cần ít nhất 1 ảnh thật từ nhà cung cấp.");
        }

        Instant now = Instant.now();
        List<Long> supersededIds = new ArrayList<>();
        List<SourcingQuote> priorSent = quoteRepository.findByRequestIdAndStatusForUpdate(
                request.getId(), SourcingQuoteStatus.SENT);
        for (SourcingQuote prev : priorSent) {
            if (!prev.getId().equals(quote.getId())) {
                prev.setStatus(SourcingQuoteStatus.SUPERSEDED);
                prev.setUpdatedAt(now);
                quoteRepository.save(prev);
                supersededIds.add(prev.getId());
            }
        }
        quoteRepository.flush();
        expireSessionsAfterCommit(supersededIds);

        int depositPct = depositService.getDepositPercent();
        BigDecimal depositAmount = SourcingDepositService.computeDepositAmount(quote.getPriceVnd(), depositPct);
        quote.setDepositPercent(depositPct);
        quote.setDepositAmountVnd(depositAmount);
        quote.setStatus(SourcingQuoteStatus.SENT);
        quote.setApprovedByAccountId(currentAccountId());
        quote.setApprovedAt(now);
        quote.setSentAt(now);
        quote.setExpiresAt(now.plus(quote.getValidityDays(), ChronoUnit.DAYS));
        quote.setUpdatedAt(now);
        SourcingQuote saved = quoteRepository.save(quote);

        request.setStatus(SourcingRequestStatus.QUOTED);
        request.setUpdatedAt(now);
        requestRepository.save(request);

        emailService.notifyQuoteSent(request, saved.getVersionNo(), saved.getPriceVnd().toBigInteger().toString());
        return toQuoteRes(saved, true);
    }

    @Transactional(readOnly = true)
    public SourcingSettingsRes getSettings() {
        return new SourcingSettingsRes(depositService.getDepositPercent());
    }

    @Transactional
    public SourcingSettingsRes updateDepositPercent(int depositPercent) {
        int updated = depositService.updateDepositPercent(depositPercent, currentAccountId());
        return new SourcingSettingsRes(updated);
    }

    @Transactional
    public int expireStaleQuotes() {
        Instant now = Instant.now();
        List<Long> requestIds = requestRepository.findRequestIdsWithExpiredSentQuotes(now);
        int expiredCount = 0;
        for (Long requestId : requestIds) {
            SourcingRequest request = requestRepository.findByIdForUpdate(requestId).orElse(null);
            if (request != null && expireIfDue(request)) {
                expiredCount++;
            }
        }
        return expiredCount;
    }

    private boolean expireIfDue(SourcingRequest request) {
        if (request.getStatus() != SourcingRequestStatus.QUOTED) {
            return false;
        }
        Instant now = Instant.now();
        List<SourcingQuote> sent = quoteRepository.findByRequestIdAndStatusForUpdate(
                request.getId(), SourcingQuoteStatus.SENT);
        boolean changed = false;
        List<Long> expiredIds = new ArrayList<>();
        for (SourcingQuote q : sent) {
            if (q.getExpiresAt() != null && !q.getExpiresAt().isAfter(now)) {
                q.setStatus(SourcingQuoteStatus.EXPIRED);
                q.setUpdatedAt(now);
                quoteRepository.save(q);
                expiredIds.add(q.getId());
                changed = true;
            }
        }
        expireSessionsAfterCommit(expiredIds);
        if (changed) {
            request.setStatus(SourcingRequestStatus.EXPIRED);
            request.setUpdatedAt(now);
            requestRepository.save(request);
        }
        return changed;
    }

    private void closeOpenQuotes(Long requestId) {
        Instant now = Instant.now();
        List<Long> sentIds = new ArrayList<>();
        for (SourcingQuote q : quoteRepository.findByRequest_IdOrderByVersionNoDesc(requestId)) {
            if (q.getStatus() == SourcingQuoteStatus.SENT || q.getStatus() == SourcingQuoteStatus.DRAFT) {
                if (q.getStatus() == SourcingQuoteStatus.SENT) {
                    sentIds.add(q.getId());
                }
                q.setStatus(SourcingQuoteStatus.SUPERSEDED);
                q.setUpdatedAt(now);
                quoteRepository.save(q);
            }
        }
        expireSessionsAfterCommit(sentIds);
    }

    /** Expire open Stripe sessions of these quotes once the state change is committed (never inside the DB tx). */
    private void expireSessionsAfterCommit(List<Long> quoteIds) {
        if (quoteIds == null || quoteIds.isEmpty()) {
            return;
        }
        List<Long> ids = List.copyOf(quoteIds);
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            sessionExpiry.expireQuoteSessionsAfterCommit(ids);
                        }
                    });
        } else {
            sessionExpiry.expireQuoteSessionsAfterCommit(ids);
        }
    }

    private SourcingMessage saveMessage(
            SourcingRequest request, SourcingSenderRole senderRole, Long accountId, String senderName,
            SourcingMessageCreateReq req) {
        String body = req == null ? null : trimToNull(req.getBody());
        List<String> urls = req == null || req.getImageUrls() == null ? List.of() : req.getImageUrls();
        if (body == null && urls.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng nhập nội dung hoặc đính kèm ít nhất 1 ảnh.");
        }
        SourcingMessage message = SourcingMessage.builder()
                .request(request)
                .senderRole(senderRole)
                .senderAccountId(accountId)
                .senderName(senderName)
                .body(body)
                .createdAt(Instant.now())
                .build();
        int idx = 0;
        for (String url : urls) {
            String validUrl = imageService.validateOwnedOrStoredImageUrl(url);
            message.getPhotos().add(SourcingMessagePhoto.builder()
                    .message(message)
                    .imageUrl(validUrl)
                    .sortOrder(idx++)
                    .build());
        }
        request.setUpdatedAt(Instant.now());
        requestRepository.save(request);
        return messageRepository.save(message);
    }

    private void attachSupplierPhotos(SourcingQuote quote, List<String> rawPhotos) {
        if (rawPhotos == null || rawPhotos.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Báo giá cần ít nhất 1 ảnh thật từ nhà cung cấp.");
        }
        int idx = 0;
        for (String raw : rawPhotos) {
            String validUrl = imageService.validateOwnedOrStoredImageUrl(raw);
            quote.getPhotos().add(SourcingQuotePhoto.builder()
                    .quote(quote)
                    .imageUrl(validUrl)
                    .sortOrder(idx++)
                    .build());
        }
    }

    private SourcingRequestDetailRes buildDetail(SourcingRequest request, boolean includeDraftQuotes) {
        List<SourcingPhotoRes> photos = request.getPhotos().stream()
                .map(p -> new SourcingPhotoRes(
                        p.getId(),
                        p.getImageUrl(),
                        p.getCroppedImageUrl(),
                        (p.getCropX() != null && p.getCropY() != null
                                && p.getCropWidth() != null && p.getCropHeight() != null)
                                ? new CropRectDto(p.getCropX(), p.getCropY(), p.getCropWidth(), p.getCropHeight())
                                : null))
                .toList();

        List<SourcingLookalike> rawLookalikes = lookalikeRepository.findByRequestIdWithProduct(request.getId());
        Map<Long, BigDecimal> priced = new HashMap<>();
        for (SourcingLookalike l : rawLookalikes) {
            if (l.getProduct() != null && l.getProduct().getPrice() != null) {
                priced.put(l.getProduct().getId(), l.getProduct().getPrice());
            }
        }
        Map<Long, SaleView> sales = priced.isEmpty() ? Collections.emptyMap() : salePricing.views(priced, false);
        List<SourcingLookalikeRes> lookalikes = rawLookalikes.stream()
                .filter(l -> l.getProduct() != null)
                .filter(l -> includeDraftQuotes || isLive(l.getProduct()))
                .map(l -> {
                    Product p = l.getProduct();
                    SaleView sale = sales.get(p.getId());
                    boolean live = isLive(p);
                    return new SourcingLookalikeRes(
                            p.getId(),
                            p.getProductName(),
                            p.getBrand() != null ? p.getBrand().getName() : null,
                            p.getPrice(),
                            sale != null ? sale.salePrice() : null,
                            sale != null ? sale.percent() : null,
                            p.getImageUrl(),
                            l.getScore(),
                            live);
                })
                .toList();

        List<SourcingMessageRes> messages = messageRepository.findThreadByRequestId(request.getId()).stream()
                .map(this::toMessageRes)
                .toList();

        List<SourcingQuote> allQuotes = quoteRepository.findByRequestIdWithPhotos(request.getId());
        Long latestSentId = allQuotes.stream()
                .filter(q -> q.getStatus() == SourcingQuoteStatus.SENT)
                .map(SourcingQuote::getId)
                .findFirst()
                .orElse(null);

        Instant now = Instant.now();
        List<SourcingQuoteRes> quotes = allQuotes.stream()
                .filter(q -> includeDraftQuotes || q.getStatus() != SourcingQuoteStatus.DRAFT)
                .map(q -> {
                    boolean acceptable = q.getId().equals(latestSentId)
                            && request.getStatus() == SourcingRequestStatus.QUOTED
                            && (q.getExpiresAt() == null || q.getExpiresAt().isAfter(
                                    now.plus(SourcingDepositService.MIN_SESSION_MINUTES, ChronoUnit.MINUTES)));
                    return toQuoteRes(q, acceptable);
                })
                .toList();

        SourcingLinkedOrderRes linkedOrder = orderRepository.findBySourcingRequestId(request.getId())
                .map(order -> {
                    PaymentStatus paymentStatus = invoiceRepository.findByOrderId(order.getId())
                            .map(Invoice::getStatus)
                            .orElse(null);
                    return new SourcingLinkedOrderRes(
                            order.getId(),
                            order.getOrderCode(),
                            order.getStatus(),
                            order.getTotalAmount(),
                            order.getDepositPaidAmount(),
                            order.getRemainingCodAmount(),
                            paymentStatus);
                })
                .orElse(null);

        return new SourcingRequestDetailRes(
                request.getId(),
                request.getRequestCode(),
                request.getStatus(),
                request.getDescription(),
                request.getSizeWish(),
                request.getColorWish(),
                request.getBudgetVnd(),
                request.getContactEmail(),
                request.getContactPhone(),
                request.getSourceProductId(),
                customerFullName(request.getCustomer()),
                request.getClosedByRole(),
                request.getCloseReason(),
                request.getClosedAt(),
                request.getOrderedAt(),
                depositService.getDepositPercent(),
                photos,
                lookalikes,
                messages,
                quotes,
                linkedOrder,
                request.getCreatedAt(),
                request.getUpdatedAt());
    }

    private static boolean isLive(Product p) {
        return !Boolean.TRUE.equals(p.getIsDeleted())
                && p.getStatus() == ProductStatus.ACTIVE
                && p.getPublicationStatus() == PublicationStatus.PUBLISHED;
    }

    private PageResponse<SourcingRequestSummaryRes> toSummaryPage(Page<SourcingRequest> page, boolean includeDraft) {
        List<SourcingRequestSummaryRes> content = page.getContent().stream().map(r -> {
            String primaryPhoto = r.getPhotos() != null && !r.getPhotos().isEmpty()
                    ? Optional.ofNullable(r.getPhotos().getFirst().getCroppedImageUrl())
                            .orElse(r.getPhotos().getFirst().getImageUrl())
                    : null;
            List<SourcingQuote> quotes = quoteRepository.findByRequest_IdOrderByVersionNoDesc(r.getId());
            SourcingQuote latestQuote = quotes.stream()
                    .filter(q -> includeDraft || q.getStatus() != SourcingQuoteStatus.DRAFT)
                    .findFirst()
                    .orElse(null);
            long msgCount = messageRepository.countByRequest_Id(r.getId());
            return new SourcingRequestSummaryRes(
                    r.getId(),
                    r.getRequestCode(),
                    r.getStatus(),
                    r.getDescription(),
                    r.getSizeWish(),
                    r.getColorWish(),
                    r.getBudgetVnd(),
                    r.getContactEmail(),
                    r.getContactPhone(),
                    customerFullName(r.getCustomer()),
                    primaryPhoto,
                    r.getPhotos() != null ? r.getPhotos().size() : 0,
                    msgCount,
                    latestQuote != null ? latestQuote.getStatus() : null,
                    latestQuote != null ? latestQuote.getPriceVnd() : null,
                    latestQuote != null ? latestQuote.getExpiresAt() : null,
                    r.getCreatedAt(),
                    r.getUpdatedAt());
        }).toList();
        return PageResponse.<SourcingRequestSummaryRes>builder()
                .content(content)
                .pageNumber(page.getNumber())
                .pageSize(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .isLast(page.isLast())
                .build();
    }

    private SourcingMessageRes toMessageRes(SourcingMessage m) {
        List<String> urls = m.getPhotos() == null ? List.of()
                : m.getPhotos().stream().map(SourcingMessagePhoto::getImageUrl).toList();
        return new SourcingMessageRes(
                m.getId(), m.getSenderRole(), m.getSenderName(), m.getBody(), urls, m.getCreatedAt());
    }

    private SourcingQuoteRes toQuoteRes(SourcingQuote q, boolean acceptable) {
        List<String> photos = q.getPhotos() == null ? List.of()
                : q.getPhotos().stream().map(SourcingQuotePhoto::getImageUrl).toList();
        BigDecimal remaining = q.getPriceVnd().subtract(q.getDepositAmountVnd()).setScale(2, RoundingMode.HALF_UP);
        return new SourcingQuoteRes(
                q.getId(),
                q.getVersionNo(),
                q.getStatus(),
                photos,
                q.getPriceVnd(),
                q.getLeadTimeDays(),
                q.getValidityDays(),
                q.getChosenSize(),
                q.getChosenColor(),
                q.getNote(),
                q.getDepositPercent(),
                q.getDepositAmountVnd(),
                remaining,
                acceptable,
                q.getApprovedAt(),
                q.getSentAt(),
                q.getExpiresAt(),
                q.getAcceptedAt(),
                q.getDeclinedAt(),
                q.getDeclineReason(),
                q.getCreatedAt(),
                q.getDraftRevision() == null ? 0 : q.getDraftRevision());
    }

    private String generateRequestCode() {
        String date = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String prefix = "SR-" + date + "-";
        long count = requestRepository.countByRequestCodeStartingWith(prefix);
        int seq = (int) count + 1;
        String code = String.format("%s%03d", prefix, seq);
        while (requestRepository.existsByRequestCode(code)) {
            seq++;
            code = String.format("%s%03d", prefix, seq);
        }
        return code;
    }

    private Customer currentCustomer() {
        String username = SecurityUtils.getCurrentUsername()
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        return userRepository.findByAccount_Username(username)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
    }

    private Long currentAccountId() {
        return SecurityUtils.getCurrentUsername()
                .flatMap(accountRepository::findByUsername)
                .map(a -> a.getId())
                .orElse(null);
    }

    private static BigDecimal normalizeVndPrice(BigDecimal raw) {
        if (raw == null || raw.signum() <= 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giá báo phải lớn hơn 0.");
        }
        if (raw.compareTo(SourcingDepositService.MAX_PRICE_VND) > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giá báo vượt mức tối đa cho phép.");
        }
        try {
            return raw.setScale(0, RoundingMode.UNNECESSARY).setScale(2, RoundingMode.UNNECESSARY);
        } catch (ArithmeticException e) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giá báo VND phải là số nguyên.");
        }
    }

    private static CropRectDto validateCrop(CropRectDto crop) {
        if (crop == null) {
            return null;
        }
        if (crop.x() < 0 || crop.y() < 0 || crop.width() < 0.01 || crop.height() < 0.01
                || crop.x() + crop.width() > 1.001 || crop.y() + crop.height() > 1.001) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vùng cắt ảnh không hợp lệ.");
        }
        return crop;
    }

    private static String customerFullName(Customer c) {
        if (c == null) return null;
        String first = c.getFirstName() != null ? c.getFirstName() : "";
        String last = c.getLastName() != null ? c.getLastName() : "";
        String joined = (first + " " + last).trim();
        return joined.isEmpty() ? null : joined;
    }

    private static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static int clampSize(int size) {
        return Math.max(1, Math.min(50, size));
    }
}
