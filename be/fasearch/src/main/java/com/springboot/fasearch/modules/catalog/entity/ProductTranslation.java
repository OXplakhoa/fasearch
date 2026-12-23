package com.springboot.fasearch.modules.catalog.entity;

import java.time.LocalDateTime;

import com.springboot.fasearch.modules.product.entity.Product;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "product_translations")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProductTranslation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_sp", nullable = false)
    private Product product;

    @Column(name = "lang", length = 5, nullable = false)
    private String lang;

    @Column(name = "ten_sp", length = 255)
    private String productName;

    @Column(name = "mo_ta", columnDefinition = "TEXT")
    private String description;

    @Column(name = "locked", nullable = false)
    @Builder.Default
    private Boolean locked = Boolean.FALSE;

    @Column(name = "needs_review", nullable = false)
    @Builder.Default
    private Boolean needsReview = Boolean.FALSE;

    @Column(name = "source_hash", length = 64)
    private String sourceHash;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();

    @Column(name = "updated_by")
    private Long updatedBy;
}
