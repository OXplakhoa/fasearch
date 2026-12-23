package com.springboot.fasearch.modules.sourcing.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingSenderRole;

public final class SourcingResponses {

    private SourcingResponses() {}

    public record SourcingImageUploadRes(String imageUrl) {}

    public record SourcingPhotoRes(
            Long id,
            String imageUrl,
            String croppedImageUrl,
            CropRectDto crop) {}

    public record SourcingLookalikeRes(
            Long productId,
            String productName,
            String brandName,
            BigDecimal price,
            BigDecimal salePrice,
            Integer salePercent,
            String imageUrl,
            double score,
            boolean inStock) {}

    public record SourcingMessageRes(
            Long id,
            SourcingSenderRole senderRole,
            String senderName,
            String body,
            List<String> imageUrls,
            Instant createdAt) {}

    public record SourcingQuoteRes(
            Long id,
            int versionNo,
            SourcingQuoteStatus status,
            List<String> supplierPhotos,
            BigDecimal priceVnd,
            int leadTimeDays,
            int validityDays,
            String chosenSize,
            String chosenColor,
            String note,
            int depositPercent,
            BigDecimal depositAmountVnd,
            BigDecimal remainingCodAmountVnd,
            boolean acceptable,
            Instant approvedAt,
            Instant sentAt,
            Instant expiresAt,
            Instant acceptedAt,
            Instant declinedAt,
            String declineReason,
            Instant createdAt,
            int draftRevision) {}

    public record SourcingLinkedOrderRes(
            Long orderId,
            String orderCode,
            OrderStatus status,
            BigDecimal totalAmount,
            BigDecimal depositPaidAmount,
            BigDecimal remainingCodAmount,
            PaymentStatus paymentStatus) {}

    public record SourcingRequestSummaryRes(
            Long id,
            String requestCode,
            SourcingRequestStatus status,
            String description,
            String sizeWish,
            String colorWish,
            BigDecimal budgetVnd,
            String contactEmail,
            String contactPhone,
            String customerName,
            String primaryPhotoUrl,
            int photoCount,
            long messageCount,
            SourcingQuoteStatus latestQuoteStatus,
            BigDecimal latestQuotePriceVnd,
            Instant latestQuoteExpiresAt,
            Instant createdAt,
            Instant updatedAt) {}

    public record SourcingRequestDetailRes(
            Long id,
            String requestCode,
            SourcingRequestStatus status,
            String description,
            String sizeWish,
            String colorWish,
            BigDecimal budgetVnd,
            String contactEmail,
            String contactPhone,
            Long sourceProductId,
            String customerName,
            String closedByRole,
            String closeReason,
            Instant closedAt,
            Instant orderedAt,
            int depositPercentSetting,
            List<SourcingPhotoRes> photos,
            List<SourcingLookalikeRes> lookalikes,
            List<SourcingMessageRes> messages,
            List<SourcingQuoteRes> quotes,
            SourcingLinkedOrderRes linkedOrder,
            Instant createdAt,
            Instant updatedAt) {}

    public record SourcingSettingsRes(int depositPercent) {}
}
