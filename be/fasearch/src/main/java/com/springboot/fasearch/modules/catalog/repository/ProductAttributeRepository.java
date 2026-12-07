package com.springboot.fasearch.modules.catalog.repository;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.catalog.entity.AttributeSource;
import com.springboot.fasearch.modules.catalog.entity.ProductAttribute;

public interface ProductAttributeRepository extends JpaRepository<ProductAttribute, Long> {

    List<ProductAttribute> findByProduct_IdOrderByIdAsc(Long productId);

    List<ProductAttribute> findByProduct_IdInOrderByIdAsc(Collection<Long> productIds);

    List<ProductAttribute> findByProduct_IdAndAttributeCode(Long productId, String attributeCode);

    boolean existsByProduct_IdAndAttributeCodeAndSource(Long productId, String attributeCode, AttributeSource source);

    @Modifying
    @Query("delete from ProductAttribute pa where pa.product.id = :productId and pa.attributeCode = :attributeCode")
    void deleteByProductIdAndAttributeCode(@Param("productId") Long productId, @Param("attributeCode") String attributeCode);

    @Modifying
    @Query("delete from ProductAttribute pa where pa.product.id = :productId and pa.attributeCode = :attributeCode and pa.source = :source")
    void deleteByProductIdAndAttributeCodeAndSource(@Param("productId") Long productId, @Param("attributeCode") String attributeCode, @Param("source") AttributeSource source);
}
