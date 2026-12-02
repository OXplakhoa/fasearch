package com.springboot.fasearch.modules.user.entity;

import org.hibernate.annotations.SQLRestriction;

import java.math.BigDecimal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "hang_thanh_vien")
@SQLRestriction("da_xoa = false")
@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
public class MembershipTier {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_hang")
    private Long id;

    @Column(name = "ten_hang", length = 100, nullable = false)
    private String tierName;

    @Column(name = "nguong_diem")
    @Builder.Default
    private Integer thresholdPoint = 0;

    @Column(name = "nguong_doanh_so", precision = 19, scale = 2)
    private BigDecimal minimumCumulativePaidSales;

    @Column(name = "phien_ban_doanh_so", nullable = false)
    @Builder.Default
    private Long salesTierVersion = 0L;

    @Column(name = "discount_percent", precision = 5, scale = 2, nullable = false)
    @Builder.Default
    private BigDecimal discountPercent = BigDecimal.ZERO;

    @Column(name = "free_shipping_threshold", precision = 19, scale = 2)
    private BigDecimal freeShippingThreshold;

    @Column(name = "quyen_loi", columnDefinition = "TEXT")
    private String benefits;

    @Column(name = "da_xoa", nullable = false)
    @Builder.Default
    private Boolean isDeleted = false;
}
