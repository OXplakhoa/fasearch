package com.springboot.fasearch.modules.catalog.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "attribute_definitions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AttributeDefinition {

    @Id
    @Column(name = "code", length = 50)
    private String code;

    @Column(name = "vi_label", length = 100, nullable = false)
    private String viLabel;

    @Column(name = "en_label", length = 100, nullable = false)
    private String enLabel;

    @Column(name = "ja_label", length = 100, nullable = false)
    private String jaLabel;

    @Column(name = "multi_value", nullable = false)
    @Builder.Default
    private Boolean multiValue = Boolean.FALSE;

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
