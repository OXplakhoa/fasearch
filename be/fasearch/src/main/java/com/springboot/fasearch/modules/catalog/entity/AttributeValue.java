package com.springboot.fasearch.modules.catalog.entity;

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
@Table(name = "attribute_values")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AttributeValue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "attribute_code", nullable = false)
    private AttributeDefinition attribute;

    @Column(name = "value_code", length = 80, nullable = false)
    private String valueCode;

    @Column(name = "vi_label", length = 120, nullable = false)
    private String viLabel;

    @Column(name = "en_label", length = 120, nullable = false)
    private String enLabel;

    @Column(name = "ja_label", length = 120, nullable = false)
    private String jaLabel;

    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    @Column(name = "active", nullable = false)
    @Builder.Default
    private Boolean active = Boolean.TRUE;

    public String labelFor(String lang) {
        if ("en".equals(lang)) {
            return enLabel != null && !enLabel.isBlank() ? enLabel : viLabel;
        }
        if ("ja".equals(lang)) {
            return jaLabel != null && !jaLabel.isBlank() ? jaLabel : (enLabel != null && !enLabel.isBlank() ? enLabel : viLabel);
        }
        return viLabel;
    }
}
