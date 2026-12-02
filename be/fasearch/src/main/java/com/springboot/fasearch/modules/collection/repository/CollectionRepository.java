package com.springboot.fasearch.modules.collection.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.collection.entity.Collection;

public interface CollectionRepository extends JpaRepository<Collection, Long> {
    List<Collection> findAllByActiveTrueOrderBySortOrderAscIdAsc();

    List<Collection> findAllByOrderBySortOrderAscIdAsc();

    Optional<Collection> findBySlugAndActiveTrue(String slug);

    boolean existsBySlug(String slug);

    boolean existsBySlugAndIdNot(String slug, Long id);
}
