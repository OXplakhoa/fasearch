package com.springboot.fasearch.modules.catalog.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.catalog.entity.AttributeDefinition;

public interface AttributeDefinitionRepository extends JpaRepository<AttributeDefinition, String> {

    List<AttributeDefinition> findByActiveTrueOrderBySortOrderAsc();
}
