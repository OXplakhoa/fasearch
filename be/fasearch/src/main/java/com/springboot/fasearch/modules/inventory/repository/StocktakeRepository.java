package com.springboot.fasearch.modules.inventory.repository;

import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.inventory.entity.Stocktake;

public interface StocktakeRepository extends JpaRepository<Stocktake, Long>, JpaSpecificationExecutor<Stocktake> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Stocktake r where r.id = :id")
    Optional<Stocktake> findByIdForUpdate(@Param("id") Long id);

    Optional<Stocktake> findByStocktakeCode(String stocktakeCode);

    boolean existsByStocktakeCode(String stocktakeCode);

    long countByStocktakeCodeStartingWith(String prefix);
}
