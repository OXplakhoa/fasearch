package com.springboot.fasearch.modules.catalog.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.catalog.entity.SizeChartRow;

public interface SizeChartRowRepository extends JpaRepository<SizeChartRow, Long> {
}
