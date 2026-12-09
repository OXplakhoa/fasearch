package com.springboot.fasearch.modules.sourcing.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.sourcing.entity.SourcingLookalike;

public interface SourcingLookalikeRepository extends JpaRepository<SourcingLookalike, Long> {

    @Query("""
            select l from SourcingLookalike l
            join fetch l.product p
            left join fetch p.brand
            where l.request.id = :requestId
            order by l.rankOrder asc, l.id asc
            """)
    List<SourcingLookalike> findByRequestIdWithProduct(@Param("requestId") Long requestId);
}
