package com.springboot.fasearch.modules.sale.entity;

import java.math.BigDecimal;
import java.math.RoundingMode;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "sale_campaign_item")
@Getter
@Setter
@NoArgsConstructor
public class SaleCampaignItem {
    private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_id", nullable = false)
    private SaleCampaign campaign;

    @Column(name = "product_id", nullable = false)
    private Long productId;

    @Column(name = "sale_price", precision = 15, scale = 2)
    private BigDecimal salePrice;

    @Column(name = "percent_off")
    private Integer percentOff;

    @Column
    private Integer quota;

    /** Written only by the atomic claim/restore queries, never by entity saves (an admin edit must not overwrite it). */
    @Column(nullable = false, updatable = false)
    private Integer sold = 0;

    @Column(nullable = false, length = 16)
    private String status = "ACTIVE";

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    /** Units still on sale; null means unlimited. */
    public Integer remaining() {
        return quota == null ? null : Math.max(quota - sold, 0);
    }

    /**
     * Price for a product with the given regular price, or null when this row would not be a discount.
     * Percent rows round to the nearest 1,000 dong so shelf prices stay clean.
     */
    public BigDecimal priceFor(BigDecimal original) {
        if (original == null || original.signum() <= 0) return null;
        BigDecimal price;
        if (salePrice != null) {
            price = salePrice;
        } else if (percentOff != null) {
            price = original.multiply(BigDecimal.valueOf(100L - percentOff)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP)
                    .divide(THOUSAND, 0, RoundingMode.HALF_UP).multiply(THOUSAND);
            if (price.signum() <= 0) price = THOUSAND;
        } else {
            return null;
        }
        price = price.setScale(2, RoundingMode.HALF_UP);
        return price.compareTo(original) < 0 ? price : null;
    }
}
