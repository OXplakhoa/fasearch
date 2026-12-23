package com.springboot.fasearch.modules.catalog.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.catalog.entity.ProductTranslation;

public interface ProductTranslationRepository extends JpaRepository<ProductTranslation, Long> {

    List<ProductTranslation> findByProduct_IdOrderByLangAsc(Long productId);

    Optional<ProductTranslation> findByProduct_IdAndLang(Long productId, String lang);

    List<ProductTranslation> findByProduct_IdInAndLang(Collection<Long> productIds, String lang);
}
