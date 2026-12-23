package com.springboot.fasearch.modules.sourcing.entity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.springboot.fasearch.modules.user.entity.Customer;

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
@Table(name = "sourcing_request")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SourcingRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "request_code", length = 50, nullable = false, unique = true)
    private String requestCode;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 30, nullable = false)
    @Builder.Default
    private SourcingRequestStatus status = SourcingRequestStatus.OPEN;

    @Column(name = "description", columnDefinition = "TEXT", nullable = false)
    private String description;

    @Column(name = "size_wish", length = 100)
    private String sizeWish;

    @Column(name = "color_wish", length = 100)
    private String colorWish;

    @Column(name = "budget_vnd", precision = 15, scale = 2)
    private BigDecimal budgetVnd;

    @Column(name = "contact_email", length = 150)
    private String contactEmail;

    @Column(name = "contact_phone", length = 30)
    private String contactPhone;

    @Column(name = "source_product_id")
    private Long sourceProductId;

    @Column(name = "closed_by_role", length = 20)
    private String closedByRole;

    @Column(name = "closed_by_account_id")
    private Long closedByAccountId;

    @Column(name = "close_reason", columnDefinition = "TEXT")
    private String closeReason;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "ordered_by_account_id")
    private Long orderedByAccountId;

    @Column(name = "ordered_at")
    private Instant orderedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @OneToMany(mappedBy = "request", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC, id ASC")
    @Builder.Default
    private List<SourcingRequestPhoto> photos = new ArrayList<>();
}
