package com.springboot.fasearch.modules.product.dto.response;

import java.math.BigDecimal;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ProductDetailRes implements com.springboot.fasearch.modules.sale.dto.SalePriced {

    private Long id;
    private String productName;
    private Long categoryId;
    private String categoryName;
    private String categoryNameEn;
    private String material;
    private String style;
    private String description;
    private BigDecimal price;
    private String imageUrl;
    private ProductStatus status;
    private PublicationStatus publicationStatus;
    private Long brandId;
    private String brandName;
    private String brandSlug;
    private String brandLogoUrl;
    private String modelCode;
    private List<VariantRes> variants;

    /** Catalog attribute spec list (storefront labels in the requested language). */
    private List<com.springboot.fasearch.modules.catalog.dto.response.PublicProductAttributeRes> attributes;
    /** True when a size chart exists for this product's brand and category. */
    private Boolean hasSizeChart;

    private String sourceBrand;
    private java.math.BigDecimal sourcePrice;
    private String sourceCurrency;
    private String curationClass;

    /** Sale facts, present only while a live campaign discounts this product ({@code price} stays the regular price). */
    private BigDecimal originalPrice;
    private BigDecimal salePrice;
    private Integer salePercent;
    private java.time.OffsetDateTime saleEndsAt;
    private Integer saleQuota;
    private Integer saleRemaining;
    private String saleCampaignSlug;
    private Boolean saleSoldOut;

    @Override
    public void applySale(com.springboot.fasearch.modules.sale.dto.SaleView sale) {
        this.originalPrice = sale.originalPrice();
        this.salePrice = sale.salePrice();
        this.salePercent = sale.percent();
        this.saleEndsAt = sale.endsAt();
        this.saleQuota = sale.quota();
        this.saleRemaining = sale.remaining();
        this.saleCampaignSlug = sale.campaignSlug();
        this.saleSoldOut = sale.soldOut() ? Boolean.TRUE : null;
    }
}
