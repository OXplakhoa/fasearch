package com.springboot.fasearch.modules.collection.entity;

import java.io.Serializable;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "collection_product")
@IdClass(CollectionProduct.Key.class)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class CollectionProduct {
    @Id
    @Column(name = "collection_id")
    private Long collectionId;

    @Id
    @Column(name = "product_id")
    private Long productId;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private Long collectionId;
        private Long productId;
    }
}
