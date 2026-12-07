package com.springboot.fasearch.modules.catalog.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.catalog.entity.SizeChart;

public interface SizeChartRepository extends JpaRepository<SizeChart, Long> {

    @Query("select distinct sc from SizeChart sc join fetch sc.brand join fetch sc.category left join fetch sc.rows order by sc.id desc")
    List<SizeChart> findAllWithDetails();

    @Query("select sc from SizeChart sc join fetch sc.brand join fetch sc.category left join fetch sc.rows where sc.id = :id")
    Optional<SizeChart> findByIdWithDetails(@Param("id") Long id);

    @Query("select sc from SizeChart sc join fetch sc.brand join fetch sc.category left join fetch sc.rows where sc.brand.id = :brandId and sc.category.id = :categoryId")
    Optional<SizeChart> findByBrandIdAndCategoryIdWithDetails(@Param("brandId") Long brandId, @Param("categoryId") Long categoryId);

    boolean existsByBrand_IdAndCategory_Id(Long brandId, Long categoryId);

    boolean existsByBrand_IdAndCategory_IdAndIdNot(Long brandId, Long categoryId, Long id);
}
