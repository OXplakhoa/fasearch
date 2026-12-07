package com.springboot.fasearch.modules.catalog.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.catalog.entity.ProductAttributeLock;

public interface ProductAttributeLockRepository extends JpaRepository<ProductAttributeLock, ProductAttributeLock.ProductAttributeLockId> {

    List<ProductAttributeLock> findById_ProductId(Long productId);

    boolean existsById_ProductIdAndId_AttributeCode(Long productId, String attributeCode);
}
