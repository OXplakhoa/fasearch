package com.springboot.fasearch.modules.catalog.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.springboot.fasearch.modules.catalog.entity.AttributeValue;

public interface AttributeValueRepository extends JpaRepository<AttributeValue, Long> {

    @Query("select v from AttributeValue v join fetch v.attribute a where v.active = true and a.active = true order by a.sortOrder asc, v.sortOrder asc, v.id asc")
    List<AttributeValue> findAllActiveWithDefinition();

    Optional<AttributeValue> findByAttribute_CodeAndValueCodeAndActiveTrue(String attributeCode, String valueCode);
}
