package com.springboot.fasearch.modules.sourcing.entity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "sourcing_quote")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SourcingQuote {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "request_id", nullable = false)
    private SourcingRequest request;

    @Column(name = "version_no", nullable = false)
    private Integer versionNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 30, nullable = false)
    @Builder.Default
    private SourcingQuoteStatus status = SourcingQuoteStatus.DRAFT;

    @Column(name = "price_vnd", precision = 15, scale = 2, nullable = false)
    private BigDecimal priceVnd;

    @Column(name = "lead_time_days", nullable = false)
    private Integer leadTimeDays;

    @Column(name = "validity_days", nullable = false)
    @Builder.Default
    private Integer validityDays = 3;

    @Column(name = "chosen_size", length = 100)
    private String chosenSize;

    @Column(name = "chosen_color", length = 100)
    private String chosenColor;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @Column(name = "deposit_percent", nullable = false)
    @Builder.Default
    private Integer depositPercent = 50;

    @Column(name = "deposit_amount_vnd", precision = 15, scale = 2, nullable = false)
    private BigDecimal depositAmountVnd;

    @Column(name = "draft_revision", nullable = false)
    @Builder.Default
    private Integer draftRevision = 0;

    @Column(name = "drafted_by_account_id")
    private Long draftedByAccountId;

    @Column(name = "approved_by_account_id")
    private Long approvedByAccountId;

    @Column(name = "approved_at")
    private Instant approvedAt;

    @Column(name = "sent_at")
    private Instant sentAt;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "accepted_at")
    private Instant acceptedAt;

    @Column(name = "declined_at")
    private Instant declinedAt;

    @Column(name = "decline_reason", columnDefinition = "TEXT")
    private String declineReason;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @OneToMany(mappedBy = "quote", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC, id ASC")
    @Builder.Default
    private List<SourcingQuotePhoto> photos = new ArrayList<>();
}
