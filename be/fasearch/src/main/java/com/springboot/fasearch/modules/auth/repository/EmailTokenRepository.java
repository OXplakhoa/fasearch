package com.springboot.fasearch.modules.auth.repository;

import java.util.Collection;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.common.enums.EmailTokenPurpose;
import com.springboot.fasearch.modules.auth.entity.EmailToken;

public interface EmailTokenRepository extends JpaRepository<EmailToken, Long> {

    Optional<EmailToken> findByTokenHashAndPurpose(String tokenHash, EmailTokenPurpose purpose);

    Optional<EmailToken> findByTokenHashAndPurposeIn(String tokenHash, Collection<EmailTokenPurpose> purposes);

    @Modifying(flushAutomatically = true)
    @Query(value = "UPDATE email_token SET da_dung = LOCALTIMESTAMP "
            + "WHERE ma_token = :id AND da_dung IS NULL AND het_han > LOCALTIMESTAMP", nativeQuery = true)
    int consumeAtomically(@Param("id") Long id);

    @Modifying
    @Query("UPDATE EmailToken t SET t.usedAt = LOCAL DATETIME "
            + "WHERE t.account.id = :accountId AND t.purpose = :purpose AND t.usedAt IS NULL")
    int invalidateActive(@Param("accountId") Long accountId, @Param("purpose") EmailTokenPurpose purpose);

    @Modifying
    @Query("UPDATE EmailToken t SET t.usedAt = LOCAL DATETIME "
            + "WHERE t.account.id = :accountId AND t.purpose IN :purposes AND t.usedAt IS NULL")
    int invalidateActivePurposes(@Param("accountId") Long accountId, @Param("purposes") Collection<EmailTokenPurpose> purposes);
}
