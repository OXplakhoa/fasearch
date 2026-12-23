package com.springboot.fasearch.modules.sourcing.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.sourcing.entity.SourcingMessage;

public interface SourcingMessageRepository extends JpaRepository<SourcingMessage, Long> {

    @Query("""
            select distinct m from SourcingMessage m
            left join fetch m.photos
            where m.request.id = :requestId
            order by m.createdAt asc, m.id asc
            """)
    List<SourcingMessage> findThreadByRequestId(@Param("requestId") Long requestId);

    long countByRequest_Id(Long requestId);
}
