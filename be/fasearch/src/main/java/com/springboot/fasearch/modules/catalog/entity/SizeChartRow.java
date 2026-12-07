package com.springboot.fasearch.modules.catalog.entity;

import java.math.BigDecimal;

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
@Table(name = "size_chart_rows")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SizeChartRow {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "size_chart_id", nullable = false)
    private SizeChart sizeChart;

    @Column(name = "size_label", length = 30, nullable = false)
    private String sizeLabel;

    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    @Column(name = "chest_cm", precision = 5, scale = 1)
    private BigDecimal chestCm;

    @Column(name = "waist_cm", precision = 5, scale = 1)
    private BigDecimal waistCm;

    @Column(name = "hip_cm", precision = 5, scale = 1)
    private BigDecimal hipCm;

    @Column(name = "length_cm", precision = 5, scale = 1)
    private BigDecimal lengthCm;

    @Column(name = "shoulder_cm", precision = 5, scale = 1)
    private BigDecimal shoulderCm;

    @Column(name = "sleeve_cm", precision = 5, scale = 1)
    private BigDecimal sleeveCm;

    @Column(name = "inseam_cm", precision = 5, scale = 1)
    private BigDecimal inseamCm;
}
